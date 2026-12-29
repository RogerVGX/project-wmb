import { createServer, type Server, type ServerResponse } from 'node:http';
import type { Settings, Slide, PluginStatus } from '../shared/contracts.cjs';
import { publicState, viewPage } from './plugin-view.cjs';
import { routes, views } from '../shared/display.cjs';

export class PluginServer {
 private server: Server | null = null;
 private clients = new Set<ServerResponse>();
 private revision = 0;
 private frame() {
   return 'data: ' + JSON.stringify({ ...publicState(this.getState()), revision: this.revision }) + '\n\n';
 }
 private host = '127.0.0.1';
 private port = 8765;
 constructor(private getState: () => { slide: Slide | null; settings: Settings }) {}
 status(): PluginStatus {
   const host = this.host.includes(':') && !this.host.startsWith('[') ? `[${this.host}]` : this.host;
   return { running: !!this.server?.listening, host: this.host, port: this.port, clients: this.clients.size, urls: Object.fromEntries(views.map(v => [v, `http://${host}:${this.port}/view/${routes[v]}`])) as PluginStatus['urls'] };
 }
 async start(host: string, port: number): Promise<PluginStatus> {
   if (this.server) throw new Error('El servidor ya está activo');
   if (typeof host !== 'string' || !host.trim() || host.length > 255 || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Dirección o puerto inválido');
   const server = createServer((req, res) => {
     const path = new URL(req.url || '/', 'http://localhost').pathname;
     if (req.method !== 'GET') { res.writeHead(405).end(); return; }
     if (path === '/events') {
       res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
       this.clients.add(res); res.write(this.frame());
       req.on('close', () => this.clients.delete(res)); return;
     }
     const [, route, view, ...extra] = path.split('/');
     const name = views.find(v => v === view || routes[v] === view);
     if (!name || extra.length) { res.writeHead(404).end('Not found'); return; }
     res.setHeader('Cache-Control', 'no-store');
     res.setHeader('X-Content-Type-Options', 'nosniff');
     if (route === 'css') {
       res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
       res.end(this.getState().settings.viewCss[name]);
     } else if (route === 'image') {
       const image = this.getState().settings.html[name].image;
       if (!image) { res.writeHead(404).end(); return; }
       res.writeHead(200, { 'Content-Type': image.slice(5, image.indexOf(';')) });
       res.end(Buffer.from(image.slice(image.indexOf(',') + 1), 'base64'));
     } else if (route === 'view') {
       res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
       res.end(viewPage(name));
     } else res.writeHead(404).end('Not found');
   });
   this.server = server;
   try { await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => { server.off('error', reject); resolve(); }); }); }
   catch (error) { this.server = null; throw error; }
   this.host = host; this.port = port;
   return this.status();
 }
 publish(stylesChanged = false): void {
   if (stylesChanged) this.revision++;
   if (!this.clients.size) return;
   const message = this.frame();
   for (const client of this.clients) client.write(message);
 }
 async stop(): Promise<PluginStatus> {
   const server = this.server; this.server = null;
   for (const client of this.clients) client.end();
   this.clients.clear();
   if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
   return this.status();
 }
}
