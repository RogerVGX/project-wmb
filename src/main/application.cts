import { app, BrowserWindow, dialog, ipcMain, Menu, MenuItem, nativeTheme } from 'electron';
import { ThemeStore } from './theme-store.cjs';
import { registerThemes, themeMenu } from './theme-ipc.cjs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { openDatabase, importJson, listSermons, getParagraphs, activity, toggleBookmark, getSlide, recordHistory } from './database.cjs';
import type { ImportCommand, SearchOptions, Selection, Slide } from '../shared/contracts.cjs';
import { adjacent } from '../shared/navigation.cjs';
import { splitParagraph } from '../shared/split.cjs';
import { displayPreference, readSettings, writeSettings } from './settings.cjs';
import { createProjection } from './projection.cjs';
import { confirmClose } from './confirm-close.cjs';
import { PluginServer } from './plugin-server.cjs';
import { ContentSearch } from './search-worker.cjs';
import { ensureLibrary } from './seed.cjs';
import { importFolder, importLanguage } from './import-folder.cjs';
import { openLatestRelease, registerUpdateCheck } from './update-ipc.cjs';

function searchOptions(value: unknown): SearchOptions | boolean {
 if (typeof value === 'boolean') return value;
 if (value && typeof value === 'object') {
   const { exact, whole, match } = value as Partial<SearchOptions>;
   if (typeof exact === 'boolean' && typeof whole === 'boolean' && (match === 'all' || match === 'any')) {
     return { exact, whole, match };
   }
 }
 throw new Error('Filtros de búsqueda inválidos');
}

function selection(value: unknown): Selection {
 if (!value || typeof value !== 'object') throw new Error('Seleccion invalida');
 const s = value as Record<string, unknown>;
 if (typeof s.sermonId !== 'string' || !s.sermonId || typeof s.language !== 'string' || !s.language || typeof s.position !== 'number' || !Number.isSafeInteger(s.position) || s.position < 0) throw new Error('Seleccion invalida');
 if (s.part !== undefined && (typeof s.part !== 'number' || !Number.isSafeInteger(s.part) || s.part < 0)) throw new Error('Fragmento invalido');
 return { sermonId: s.sermonId, language: s.language, position: s.position, part: s.part as number | undefined };
}
export function startControl(icon:string, attachSplash:(control:BrowserWindow)=>void) {
 const profile = app.getPath('userData');
 const dbPath = app.isPackaged ? ensureLibrary(profile, process.resourcesPath) : join(profile, 'wmb.sqlite');
 const db = openDatabase(dbPath);
 const contentSearch = new ContentSearch(dbPath);
 let live: Slide | null = null;
 let settings = readSettings(db);
 nativeTheme.themeSource = settings.uiMode;
 const themes = new ThemeStore(db,settings.theme);
 const plugin = new PluginServer(() => ({ slide: live, settings }));
 function load(window: BrowserWindow, projectionView = false) {
   const hash = projectionView ? 'projection' : '';
   const devUrl = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
   if (devUrl) {
     const url = new URL(devUrl);
     url.hash = hash;
     return window.loadURL(url.toString());
   }
   return window.loadFile(join(__dirname, '../../dist/index.html'), { hash });
 }
 const prefs = { preload: join(__dirname, '../preload/index.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true };
 const control = new BrowserWindow({ icon, show:false, width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#101218', webPreferences: prefs });
 attachSplash(control);
 const menu = Menu.getApplicationMenu() ?? Menu.buildFromTemplate([
   { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }, { role: 'help' },
 ]);
 const help = menu.items.find(item => item.role === 'help' || item.label.replaceAll('&', '') === 'Help');
 help?.submenu?.append(new MenuItem({ label: 'Open releases on GitHub', click: openLatestRelease }));
 function focusControl() {
   if (control.isDestroyed() || (!control.isVisible() && !control.isMinimized())) return;
   if (control.isMinimized()) control.restore();
   control.show();
   control.focus();
 }
 function publish(next: Selection | null) {
   if (next) {
     const slide = getSlide(db, next);
     if (!slide) throw new Error('Párrafo no encontrado');
     const parts = splitParagraph(slide.text, settings.splitEnabled, settings.splitLimit);
     const part = next.part ?? 0;
     if (part >= parts.length) throw new Error('Fragmento no encontrado');
     projection.resume();
     recordHistory(db, next);
     live = { ...slide, part, parts: parts.length, text: parts[part] };
   } else {
     live = null;
   }
   for (const window of [control, projection.window]) {
     if (window && !window.isDestroyed()) window.webContents.send('projection:live', live);
   }
   plugin.publish();
 }
 const projection = createProjection(control, { icon, webPreferences: prefs }, win => load(win, true), () => {
   publish(null);
   focusControl();
 }, stopOnEscape, displayPreference(db));
 function stopOnEscape(event: Electron.Event, input: Electron.Input) {
   if (input.type !== 'keyDown' || (input.key !== 'Escape' && input.code !== 'Escape')) return;
   if (!projection.presenting && !live) return;
   event.preventDefault();
   projection.end();
 }
 control.webContents.on('before-input-event', stopOnEscape);
 const limits = new Set([50,60,70,80,90,100,120,140,150,160,180,200,225,250,275,300,350,400,500,settings.splitLimit]);
 const choices = [0, ...Array.from(limits).sort((a,b) => a - b)];
 const splitMenu = Menu.buildFromTemplate(choices.map(limit => ({
   label: limit ? limit + ' characters' : 'Disabled',
   type: 'radio' as const,
   checked: (settings.splitEnabled ? settings.splitLimit : 0) === limit,
   click: () => {
     settings = writeSettings(db, { ...settings, splitEnabled: !!limit, splitLimit: limit || settings.splitLimit });
     control.webContents.send('settings:changed', settings);
   }
 })));
 function importItem(label: string, action: ImportCommand) {
   return { label, click: () => {
     if (importing) return;
     focusControl();
     control.webContents.send('sermons:import-command', action);
   } };
 }
 menu.append(new MenuItem({ label: 'Tools', submenu: [
   importItem('Import language…', 'language'),
   importItem('Import JSON…', 'json'),
   importItem('Import folder…', 'folder'),
   { type: 'separator' },
   { label: 'Split long paragraphs', submenu: splitMenu },
   { type: 'separator' },
   { label: 'Plugin', click: () => { focusControl(); control.webContents.send('plugin:open'); } }
 ] }));
 menu.append(themeMenu(command => { focusControl(); control.webContents.send('themes:command',command); }));
 Menu.setApplicationMenu(menu);
 registerThemes(control,()=>projection.window,themes);
 const controlOnly = (event: Electron.IpcMainInvokeEvent) => { if (event.sender !== control.webContents) throw new Error('Operacion no permitida'); };
 let importing = false;
 async function selectImport(event: Electron.IpcMainInvokeEvent, language: unknown, folder: boolean) {
   controlOnly(event);
   const fallback = importLanguage(language);
   if (importing) throw new Error('Ya hay una importación en curso.');
   importing = true;
   try {
     const result = await dialog.showOpenDialog(control, folder
       ? { title: 'Importar carpeta de sermones JSON', properties: ['openDirectory'] }
       : { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
     const path = result.filePaths[0];
     if (result.canceled || !path) return null;
     if (!folder) {
       const result = importJson(db, path, fallback);
       contentSearch.reset();
       return result;
     }
     return await importFolder(db, path, fallback, progress => {
       if (!event.sender.isDestroyed()) event.sender.send('sermons:import-progress', progress);
     }).finally(() => contentSearch.reset());
   } finally {
     importing = false;
   }
 }
 ipcMain.handle('sermons:import-json', (event, language: unknown) => selectImport(event, language, false));
 ipcMain.handle('sermons:import-folder', (event, language: unknown) => selectImport(event, language, true));
 ipcMain.handle('sermons:list', event => { controlOnly(event); return listSermons(db); });
 ipcMain.handle('sermons:paragraphs', (event, id: unknown, language: unknown) => {
   controlOnly(event);
   if (typeof id !== 'string' || typeof language !== 'string') throw new Error('Argumentos invalidos');
   return getParagraphs(db, id, language);
 });
 ipcMain.handle('sermons:search', (event, query: unknown, options: unknown = false) => {
   controlOnly(event);
   if (typeof query !== 'string' || query.length > 500) throw new Error('Consulta invalida');
   return contentSearch.query(query, searchOptions(options));
 });
 ipcMain.handle('activity:bookmarks', event => { controlOnly(event); return activity(db, 'bookmarks'); });
 ipcMain.handle('activity:history', event => { controlOnly(event); return activity(db, 'history'); });
 ipcMain.handle('activity:toggle-bookmark', (event, s: unknown) => { controlOnly(event); toggleBookmark(db, selection(s)); });
 ipcMain.handle('projection:displays', event => { controlOnly(event); return projection.displays(); });
 ipcMain.handle('projection:identify', event => { controlOnly(event); return projection.identify(); });
 ipcMain.handle('projection:close', event => { controlOnly(event); projection.end(); });
 ipcMain.handle('projection:open', (event, id: unknown) => {
   controlOnly(event);
   if (typeof id !== 'number' || !Number.isSafeInteger(id)) throw new Error('Monitor inválido');
   projection.open(id);
   if (live) projection.window?.webContents.send('projection:live',live);
 });
 ipcMain.handle('projection:get-live', event => {
   if (event.sender === control.webContents) return live;
   if (event.sender !== projection.window?.webContents) throw new Error('Operacion no permitida');
   // Hot-plug during an HTML-only broadcast must not preload the previous paragraph.
   return projection.presenting ? live : null;
 });
 ipcMain.handle('projection:set-live', (event, value: unknown) => {
   controlOnly(event);
   publish(value === null ? null : selection(value));
 });
 ipcMain.handle('projection:step', (event, direction: unknown) => {
   controlOnly(event);
   if (direction !== -1 && direction !== 1) throw new Error('Dirección inválida');
   const current = live;
   if (!current) return;
   const next = adjacent(current, direction, settings, position =>
     getSlide(db, { ...current, position })?.text);
   if (next) publish(next);
 });
 ipcMain.handle('settings:get', event => { if (event.sender !== control.webContents && event.sender !== projection.window?.webContents) throw new Error('Operacion no permitida'); return settings; });
 ipcMain.handle('settings:save', (event, value: unknown) => {
   controlOnly(event);
   // An open dialog can still have the split settings from before the last menu click.
   if (!value || typeof value !== 'object') throw new Error('Configuración inválida');
   const previous = settings;
   const {uiMode,previewWidth,themesWidth} = settings;
   settings = writeSettings(db, { uiMode,previewWidth,themesWidth,...value, splitEnabled: settings.splitEnabled, splitLimit: settings.splitLimit });
   if (previous.uiMode !== settings.uiMode) nativeTheme.themeSource = settings.uiMode;
   // Retain the legacy settings:save path for the original three Public themes.
   if (previous.theme !== settings.theme && themes.book.themes.some(t=>t.id===settings.theme)) {
     themes.select(settings.theme);
     projection.window?.webContents.send('themes:changed',themes.current);
     control.webContents.send('themes:changed',themes.current);
   }
   projection.window?.webContents.send('settings:changed', settings);
   // Skip operator-only changes. An identical save is the existing explicit F5 refresh.
   if (previous.theme !== settings.theme || previous.pluginFontWeight !== settings.pluginFontWeight ||
       previous.pluginInterval !== settings.pluginInterval || !isDeepStrictEqual(previous.html,settings.html) ||
       !isDeepStrictEqual(previous.viewCss,settings.viewCss) || isDeepStrictEqual(previous,settings)) plugin.publish(true);
   return settings;
 });
 ipcMain.handle('plugin:status', event => { controlOnly(event); return plugin.status(); });
 ipcMain.handle('plugin:start', (event, host: unknown, port: unknown) => { controlOnly(event); if (typeof host !== 'string' || typeof port !== 'number') throw new Error('Direccion o puerto invalido'); return plugin.start(host, port); });
 ipcMain.handle('plugin:stop', event => { controlOnly(event); return plugin.stop(); });
 if (settings.pluginAutoStart) {
   void plugin.start(settings.pluginHost, settings.pluginPort).catch(error => {
     dialog.showErrorBox('WMB Plugin', String(error));
   });
 }
 void load(control).catch(error => {
   if (!control.isDestroyed()) { dialog.showErrorBox('Project WMB', String(error)); app.quit(); }
 });
 const closing = confirmClose(control, () => !!live || projection.presenting, projection.dispose);
 const updates = registerUpdateCheck(control, () => importing, closing);
 projection.prepare();
 // Only the control's main frame may request the same close as the title bar.
 control.webContents.ipc.on('control:request-close', event => {
   if (event.senderFrame === control.webContents.mainFrame) control.close();
 });
 app.once('will-quit', event => {
   const cleanup = Promise.allSettled([plugin.stop(), contentSearch.close(), updates.dispose()]);
   db.close();
   if (updates.active) {
     // Windows are already closed. Let the worker, HTTP server and temp files
     // finish before Electron exits and launches the scheduled installer.
     event.preventDefault();
     void cleanup.then(() => app.quit());
   }
 });
}
