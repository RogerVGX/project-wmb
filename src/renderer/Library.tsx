import React, { useEffect, useMemo, useState } from 'react';
import type { SearchOptions, SearchResult, Selection, SermonSummary, Slide } from '../shared/contracts.cjs';
import { indexCatalog, initialSources, searchCatalog } from '../shared/catalog.cjs';
import { sermonReference } from '../shared/reference.cjs';

type Props = {
  sermons: SermonSummary[];
  bookmarks: Slide[];
  history: Slide[];
  select: (item: Selection) => void;
  send: (item: Selection) => void;
};
const tabs = { library: 'Biblioteca', bookmarks: 'Guardados', history: 'Historial' } as const;
type Tab = keyof typeof tabs;

export const Library = React.memo(function Library({ sermons, bookmarks, history, select, send }: Props) {
  const [tab, setTab] = useState<Tab>('library');
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState(initialSources.catalog);
  const [content, setContent] = useState(initialSources.content);
  const [options, setOptions] = useState<SearchOptions>({exact:false, whole:true, match:'all'});
  const { exact, whole, match } = options;
  const text = tab === 'library' ? query.trim() : '';
  const index = useMemo(() => indexCatalog(sermons), [sermons]);
  const hits = useMemo(() => catalog && text ? searchCatalog(index, text, options) : [],
    [index, catalog, text, options]);

  // Keep the request identity with its results so old IPC replies cannot flash on screen.
  const request = useMemo(() => content && text ? { text, options, sermons } : null,
    [content, text, options, sermons]);
  const [reply, setReply] = useState<{ request: typeof request; rows: SearchResult[]; error?: string }>();
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = setTimeout(() => {
      void window.wmb.search(request.text, request.options).then(rows => {
        if (active) setReply({request, rows});
      }).catch(error => {
        if (active) setReply({request, rows: [], error: String(error)});
      });
    }, 45);
    return () => { active = false; clearTimeout(timer); };
  }, [request]);
  const response = request && reply?.request === request ? reply : null;
  const pending = !!request && !response;
  const total = hits.length + (response?.rows.length ?? 0);

  const book = React.useCallback((s: SermonSummary, source?: 'title' | 'code') => {
    return <button className="list-item" data-hit={source} key={s.id + ':' + s.language}
      onClick={() => select({sermonId:s.id, language:s.language, position:0})}>
      <strong>{source ? sermonReference(s.title,s.id) : s.title}</strong>
      {source ? <span><em>{source === 'title' ? 'Título' : 'Código'}</em></span>
        : <span>{s.id} • {s.language.toUpperCase()} • {s.paragraphs} párrafos</span>}
    </button>;
  }, [select]);
  const allSermons = useMemo(() => sermons.map(s => book(s)), [sermons, book]);
  function excerpt(s: Slide, i: number) {
    const fromSearch = tab === 'library';
    const selection = {sermonId:s.sermonId, language:s.language, position:s.position};
    return <button className="list-item" data-hit={fromSearch ? 'paragraph' : undefined}
      key={['p',s.sermonId,s.language,s.position,i].join(':')}
      onClick={() => select(selection)} onDoubleClick={() => send(selection)}>
      <strong>{sermonReference(s.title,s.sermonId)}</strong>
      {fromSearch && <span><em>Párrafo</em></span>}
      <p>{s.text}</p>
    </button>;
  }
  const activity = tab === 'bookmarks' ? bookmarks : history;
  return <>
    <div className="sidebar-heading"><h1>Biblioteca</h1><span>{sermons.length}</span></div>
    <label className="search-label">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <input type="search" aria-label="Buscar en los sermones" placeholder="Buscar en sermones…" value={query}
        maxLength={500} onChange={e => { setQuery(e.target.value); setTab('library'); }} />
    </label>
    <div className="filters sources" role="group" aria-label="Buscar en">
      <label><input name="catalog" type="checkbox" checked={catalog} onChange={e=>setCatalog(e.target.checked)} />Títulos y código/fecha</label>
      <label><input name="content" type="checkbox" checked={content} onChange={e=>setContent(e.target.checked)} />Contenido · Párrafos (FTS5)</label>
    </div>
    <div className="filters" role="group" aria-label="Coincidencia">
      <label><input name="exact" type="checkbox" checked={exact} onChange={e=>setOptions({...options,exact:e.target.checked})} />Frase exacta</label>
      <label><input name="whole" type="checkbox" checked={whole} onChange={e=>setOptions({...options,whole:e.target.checked})} />Palabra entera</label>
      <label><input type="radio" name="match" checked={match==='all'} onChange={()=>setOptions({...options,match:'all'})} />Todas las palabras</label>
      <label><input type="radio" name="match" checked={match==='any'} onChange={()=>setOptions({...options,match:'any'})} />Cualquier palabra</label>
    </div>
    <div className="tabs">{(Object.keys(tabs) as Tab[]).map(key=>
      <button key={key} className={tab===key?'active':''} aria-pressed={tab===key} onClick={()=>setTab(key)}>{tabs[key]}</button>)}</div>
    <div className="sidebar-list" key={tab + ':' + text}>
      {tab !== 'library' ? (activity.length ? activity.map(excerpt) : <p className="empty">Aún no hay elementos aquí.</p>)
        : !text ? <><h2>SERMONES</h2>{sermons.length ? allSermons : <p className="empty">Importa un sermón para comenzar.</p>}</>
        : !catalog && !content ? <p className="empty">Activa títulos o contenido para buscar.</p>
        : <>
          <h2 aria-live="polite">RESULTADOS · {total}{pending && ' · Buscando párrafos…'}</h2>
          {hits.map(hit => book(hit.sermon, hit.source))}
          {response?.rows.map(excerpt)}
          {response?.error ? <p role="alert" className="alert">{response.error}</p>
            : !pending && !total && <p className="empty">Sin resultados.</p>}
        </>}
    </div>
  </>;
});
