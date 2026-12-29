import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import type { SearchOptions, SearchResult } from '../shared/contracts.cjs';
import { search } from './database.cjs';
import { TextIndex } from './text-index.cjs';
import { cachePath, current, metadata, readCache, saveCache } from './search-cache.cjs';

type Request = { id: number; query: string; options: boolean | SearchOptions };
type Reply = { id: number; rows: SearchResult[] } | { id: number; error: string };
type Pending = {
  query: string; options: Request['options'];
  resolve: (rows: SearchResult[]) => void; reject: (error: Error) => void;
};

if (!isMainThread && parentPort) {
  const port = parentPort;
  const db = new DatabaseSync(workerData, {readOnly:true});
  db.exec('PRAGMA busy_timeout=1500');
  const path = cachePath(workerData);
  const version = db.prepare('PRAGMA data_version');
  const dataVersion = () => Number(version.get()!.data_version);
  let seen = -1;
  let index: TextIndex;
  let timer: NodeJS.Immediate;
  let saved: ReturnType<typeof readCache>;

  function reset() {
    clearImmediate(timer);
    seen = dataVersion();
    const nextIndex = new TextIndex(db,index?.pages ?? saved?.pages);
    const meta = metadata(db,nextIndex);
    index = nextIndex;
    if (current(saved, meta, index)) return;
    const entries = index.warm();
    // Yield between translations. Never publish a snapshot that straddles a commit.
    function next() {
      if (!entries.next().done) {
        timer = setImmediate(next);
        return;
      }
      if (seen !== dataVersion()) return reset();
      saveCache(path,meta,index.pages);
      saved = {meta,pages:index.pages};
    }
    timer = setImmediate(next);
  }

  saved = readCache(path);
  if (saved?.meta.schema !== db.prepare('PRAGMA user_version').get()!.user_version) saved = undefined;
  reset();
  port.on('message', (message: Request | 'reset') => {
    if (message === 'reset') return reset();
    const { id, query, options } = message;
    try {
      // data_version is connection-local. The durable per-translation revisions
      // decide what to reuse across sessions, including after offline edits.
      if (seen !== dataVersion()) reset();
      const rows = search(db, query, options, index);
      port.postMessage({id, rows} satisfies Reply);
    } catch (error) {
      port.postMessage({id, error:String(error)} satisfies Reply);
    }
  });
}

export class ContentSearch {
  private worker?: Worker;
  private serial = 0;
  private requests = new Map<number, Pending>();

  constructor(private path: string) { this.launch(); }

  private launch() {
    // Worker threads load their entry point directly from the filesystem.
    const entry = __filename.replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');
    const worker = new Worker(entry, {workerData: this.path});
    this.worker = worker;
    worker.on('message', (reply: Reply) => {
      const request = this.requests.get(reply.id);
      this.requests.delete(reply.id);
      if ('error' in reply) request?.reject(new Error(reply.error));
      else request?.resolve(reply.rows);
    });
    const fail = (error:Error) => {
      if (worker !== this.worker) return;
      this.worker = undefined;
      for (const request of this.requests.values()) request.reject(error);
      this.requests.clear();
    };
    worker.once('error',fail);
    worker.once('exit',()=>fail(new Error('Se cerró el proceso de búsqueda.')));
    return worker;
  }

  query(query: string, options: boolean | SearchOptions) {
    const worker = this.worker ?? this.launch();
    return new Promise<SearchResult[]>((resolve,reject) => {
      const id = ++this.serial;
      this.requests.set(id,{query,options,resolve,reject});
      worker.postMessage({id,query,options} satisfies Request);
    });
  }

  reset() {
    if (!this.worker) return;
    this.worker.postMessage('reset');
    // An import may finish while an old query is running. Ignore its old ID
    // and resolve the original promise from the updated snapshot instead.
    for (const [oldId, request] of [...this.requests]) {
      this.requests.delete(oldId);
      const id = ++this.serial;
      this.requests.set(id,request);
      this.worker.postMessage({id,query:request.query,options:request.options} satisfies Request);
    }
  }
  close() { return this.worker?.terminate(); }
}
