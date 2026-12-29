import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { WmbApi, SermonSummary, Paragraph, Selection, Slide, DisplayInfo, Settings, FontWeight } from '../shared/contracts.cjs';
import { adjacent, sameSelection } from '../shared/navigation.cjs';
import { splitParagraph } from '../shared/split.cjs';
import { defaultSettings } from '../shared/display.cjs';
import { sermonReference } from '../shared/reference.cjs';
import { DisplayDialog } from './DisplayDialog';
import { Library } from './Library';
import { ReadingList } from './ReadingList';
import { ImportControls } from './ImportControls';
import { PluginPanel } from './PluginPanel';
import { UpdateBanner } from './UpdateBanner';
import './style.css';
import './display.css';
import './plugin.css';
import './workspace.css';
import './themes.css';
import { ThemePanel } from './ThemePanel';
import { Stage } from './Stage';
import { useColumns } from './Splitter';
import { blankTheme, initialThemes, type ThemeOperation } from '../shared/themes.cjs';
declare global { interface Window { wmb: WmbApi } }

function Projection() {
 const [slide, setSlide] = useState<Slide | null>(null);
 const [theme, setTheme] = useState(blankTheme);
 const [fontWeight, setFontWeight] = useState<FontWeight>(600);
 useEffect(() => {
   let liveUpdated = false, styleUpdated = false, weightUpdated = false;
   const offLive = window.wmb.onLive(value => { liveUpdated = true; setSlide(value); });
   const offStyle = window.wmb.onPublicTheme(value=>{styleUpdated=true;setTheme(value);});
   const offSettings = window.wmb.onSettings(value => { weightUpdated = true; setFontWeight(value.fontWeight); });
   void window.wmb.currentTheme().then(value=>{if(!styleUpdated)setTheme(value);});
   void window.wmb.getLive().then(value => { if (!liveUpdated) setSlide(value); });
   void window.wmb.getSettings().then(value => { if (!weightUpdated) setFontWeight(value.fontWeight); });
   return () => { offLive(); offSettings(); offStyle(); };
 }, []);
 return <div className="projection">{slide && <Stage theme={theme} weight={fontWeight} slide={slide} animate/>}</div>;
}

function App() {
 const [settings, setSettings] = useState(defaultSettings);
 const settingsRef = useRef(settings);
 const [settingsReady, setSettingsReady] = useState(false);
 const [libraryReady, setLibraryReady] = useState(false);
 const [book, setBook] = useState(()=>initialThemes());
 const theme = book.themes.find(t=>t.id===book.active)!;
 const manageThemes = useCallback(async (op:ThemeOperation)=>{
   const reply = await window.wmb.manageThemes(op);
   if(reply.book) setBook(reply.book);
   else if(reply.active) setBook(old=>({...old,active:reply.active ?? old.active}));
   return reply;
 },[]);
 const [displayOpen, setDisplayOpen] = useState(false);
 const [pluginOpen, setPluginOpen] = useState(false);
 const [sermons, setSermons] = useState<SermonSummary[]>([]);
 const [paragraphs, setParagraphs] = useState<Paragraph[]>([]);
 const [selected, setSelected] = useState<Selection | null>(null);
 const [live, setLive] = useState<Slide | null>(null);
 const [bookmarks, setBookmarks] = useState<Slide[]>([]);
 const [history, setHistory] = useState<Slide[]>([]);
 const [displays, setDisplays] = useState<DisplayInfo[]>([]);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const refresh = async () => { const [s,b,h] = await Promise.all([window.wmb.listSermons(),window.wmb.bookmarks(),window.wmb.history()]); setSermons(s); setBookmarks(b); setHistory(h); };
 async function run(action: () => Promise<void>) { try { setError(''); await action(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }
 async function saveSettings(next: Settings) { const saved = await window.wmb.saveSettings(next); settingsRef.current = saved; setSettings(saved); }
 function updateSettings(patch: Partial<Settings>) { const next = { ...settingsRef.current, ...patch }; settingsRef.current = next; setSettings(next); void run(() => saveSettings(next)); }
 useEffect(() => {
   void run(async()=>{ await Promise.all([refresh(),manageThemes({type:'list'})]); }).finally(() => setLibraryReady(true));
   let displaysUpdated = false;
   const offDisplays = window.wmb.onDisplaysChanged(list => {
     displaysUpdated = true;
     setDisplays(list);
   });
   void window.wmb.displays().then(list => {
     if (!displaysUpdated) setDisplays(list);
   }).catch(e => setError(String(e)));
   let last: Slide | null = null;
   let received = false;
   const offLive = window.wmb.onLive(next => {
     received = true;
     const previous = last;
     last = next;
     setLive(next);
     if (!next) {
       if (previous && !document.querySelector('dialog[open]') && !document.activeElement?.matches('input,textarea,select')) {
         document.querySelector<HTMLElement>('.paragraph.selected')?.focus({ preventScroll: true });
       }
       return;
     }
     if (previous && previous.sermonId === next.sermonId && previous.language === next.language) {
       setSelected(preview => sameSelection(preview, previous) ? next : preview);
     }
     void window.wmb.history().then(setHistory).catch(e => setError(String(e)));
   });
   void window.wmb.getLive().then(value => {
     if (!received) { last = value; setLive(value); }
   });
   const apply = (value: Settings) => {
     settingsRef.current = value;
     setSettings(value);
     setSettingsReady(true);
   };
   void window.wmb.getSettings().then(apply);
   const offSettings = window.wmb.onSettings(value => {
     apply(value);
     setSelected(previous => previous && { ...previous, part: 0 });
   });
   const offTheme = window.wmb.onPublicTheme(value=>setBook(old=>({...old,active:value.id})));
   const offPlugin = window.wmb.onOpenPlugin(() => { setDisplayOpen(false); setPluginOpen(true); });
   return () => { offDisplays(); offSettings(); offPlugin(); offLive(); offTheme(); };
 }, []);
 useEffect(() => {
   if (!libraryReady || !settingsReady) return;
   const frame = requestAnimationFrame(() => window.wmb.controlReady());
   return () => cancelAnimationFrame(frame);
 }, [libraryReady,settingsReady]);
 const reading = useRef<{ id: string; language: string; items: Promise<Paragraph[]> } | null>(null);
 const request = useRef(0);
 const choose = useCallback(async (s: Selection) => {
   const token = ++request.current;
   if (reading.current?.id !== s.sermonId || reading.current.language !== s.language) {
     reading.current = {id:s.sermonId, language:s.language, items:window.wmb.getParagraphs(s.sermonId, s.language)};
   }
   try {
     const items = await reading.current.items;
     if (token !== request.current) return;
     if (items[s.position]?.position !== s.position) {
       setNotice('No hay un párrafo en esta posición para el idioma elegido.');
       return;
     }
     setNotice('');
     setParagraphs(items);
     setSelected({ ...s, part: s.part ?? 0 });
   } catch (err) {
     if (token !== request.current) return;
     reading.current = null;
     throw err;
   }
 }, []);
 function sendLive(s: Selection) { return window.wmb.setLive(s); }
 useEffect(() => {
   function navigate(key: string) {
     if (document.querySelector('.theme-dialog[open]')) return;
     if (key === 'ArrowLeft' || key === 'ArrowRight') {
       void run(() => window.wmb.stepLive(key === 'ArrowLeft' ? -1 : 1));
     } else if (key === 'Enter' && selected) {
       void run(() => sendLive(selected));
     } else if (key === 'ArrowDown' || key === 'ArrowUp') {
       setSelected(prev => prev && (adjacent(prev, key === 'ArrowDown' ? 1 : -1, settings,
         pos => paragraphs[pos]?.text) ?? prev));
     }
   }
   function handler(event: KeyboardEvent) {
     if (displayOpen || pluginOpen || document.querySelector('dialog[open]') || event.defaultPrevented || event.isComposing) return;
     if (event.key === 'Escape') {
       event.preventDefault();
       if (!event.repeat) void run(() => window.wmb.closeProjection());
       return;
     }
     if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
     if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) return;
     const target = event.target instanceof Element ? event.target : null;
     if (target?.closest('input, textarea, select, [contenteditable="true"], [role="separator"]')) return;
     if (event.key === 'Enter' && (!selected || target?.closest('button:not(.paragraph), a'))) return;
     if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
       if (!selected) return;
       // Keep Enter on the reading selection even after choosing a library result.
       document.querySelector<HTMLElement>('.paragraph.selected')?.focus({ preventScroll: true });
     }
     event.preventDefault();
     if (!event.repeat || event.key !== 'Enter') navigate(event.key);
   }
   const offKey = window.wmb.onProjectionKey(navigate);
   window.addEventListener('keydown', handler);
   return () => { offKey(); window.removeEventListener('keydown', handler); };
 }, [selected, paragraphs, settings, pluginOpen, displayOpen]);
 useEffect(() => {
   const preview = document.querySelector<HTMLElement>('.paragraph.selected');
   if (document.activeElement?.matches('.paragraph')) preview?.focus({ preventScroll: true });
   preview?.scrollIntoView({ block: 'nearest' });
 }, [selected]);
 const current = paragraphs.find(p => p.position === selected?.position);
 const currentParts = current ? splitParagraph(current.text, settings.splitEnabled, settings.splitLimit) : [];
 const currentPart = Math.min(selected?.part ?? 0, Math.max(0, currentParts.length - 1));
 const title = sermons.find(s => s.id === selected?.sermonId && s.language === selected?.language)?.title;
 const languages = sermons.filter(s => s.id === selected?.sermonId);
 const isBookmarked = bookmarks.some(b => b.sermonId === selected?.sermonId && b.language === selected?.language && b.position === selected?.position);
 const selectSlide = useCallback((s: Selection) => void run(() => choose(s)), [choose]);
 const sendDirect = useCallback((s: Selection) => void run(async () => {
   await Promise.all([choose(s), sendLive(s)]);
 }), [choose]);
 const {widths,handle} = useColumns(settings,updateSettings);
 const preview:Slide|undefined = selected && current ? {
   ...selected,title:title??'',text:currentParts[currentPart],part:currentPart,parts:currentParts.length
 } : undefined;
 const light = settings.uiMode==='light';
 const monitor = displays.find(d=>d.selected);
 const monitorName = monitor && (displays.indexOf(monitor)+1)+' · '+monitor.label;
 const outputStatus = monitor?.active ? (live ? 'EN PANTALLA' : 'SIN EMISIÓN')
   : !displays.some(d=>!d.primary) ? 'SIN PANTALLA SECUNDARIA'
   : live ? 'SIN PROYECCIÓN' : 'PANTALLA LISTA';
 return <div className="app" data-mode={settings.uiMode}><header><div><img className="brand-icon" src={new URL('../../assets/wmb.png', import.meta.url).href} alt="" /><div><strong>PROJECT WMB</strong><small>Only Believe</small></div></div>
 <button className="credit" aria-expanded={settings.showCredit} disabled={!settingsReady}
   title={settings.showCredit ? 'Ocultar crédito' : 'Mostrar crédito'} aria-label={settings.showCredit ? 'Ocultar crédito' : 'Mostrar crédito'}
   onClick={() => updateSettings({ showCredit: !settings.showCredit })}>
   <span aria-hidden="true">{settings.showCredit ? '‹' : '›'}</span>
   {settings.showCredit && 'Created by: Roger Ramirez'}
 </button>
 <div className="header-actions">
 <button className="mode-toggle" disabled={!settingsReady} aria-pressed={light}
   title={light?'Cambiar a modo oscuro':'Cambiar a modo claro'}
   onClick={()=>updateSettings({uiMode:light?'dark':'light'})}>
   <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
     {light?<><circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></>:<path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>}
   </svg>
   {light?'Modo claro':'Modo oscuro'}
 </button>
 </div>
</header>
 {libraryReady && settingsReady && <UpdateBanner />}
 <div className="layout"><aside style={{ width: widths.sidebarWidth, display: settings.sidebarCollapsed ? 'none' : undefined }}>
 <Library sermons={sermons} bookmarks={bookmarks} history={history} select={selectSlide} send={sendDirect} />
 <button className="display-open" disabled={!settingsReady} onClick={() => setDisplayOpen(true)}>
   <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
     <rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4M7 21h10"/>
   </svg>Configuración de visualización
 </button>
 </aside>{!settings.sidebarCollapsed && handle('sidebarWidth')}<div className="sidebar-edge"><button className="sidebar-toggle" onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })} disabled={!settingsReady} aria-expanded={!settings.sidebarCollapsed} aria-label={settings.sidebarCollapsed ? 'Expandir biblioteca' : 'Colapsar biblioteca'} title={settings.sidebarCollapsed ? 'Expandir biblioteca' : 'Colapsar biblioteca'}>{settings.sidebarCollapsed ? '›' : '‹'}</button></div>
 <main style={{gridTemplateColumns:'minmax(300px,1fr) 10px '+widths.previewWidth+'px'}}>
 {handle('previewWidth')}
 <div className="workspace-feedback">
 <ImportControls onImported={async imported => {
   reading.current = null;
   request.current++;
   await refresh();
   setSelected(current => current && imported.some(item =>
     current.sermonId === item.id && current.language === item.language) ? null : current);
 }} />
 {error && <p className="alert" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}</div>
 <div className="previews"><section className="preview-card"><div className="card-heading"><span><i className="dot amber" /> PREVIEW</span><span>PRÓXIMO</span></div><div className="slide-content">{preview ? <Stage theme={theme} weight={settings.fontWeight} slide={preview}/> : <p className="placeholder">Selecciona un párrafo para prepararlo</p>}</div><div className="card-actions"><button disabled={!selected} onClick={() => selected && void run(async () => { await window.wmb.toggleBookmark(selected); setBookmarks(await window.wmb.bookmarks()); })}>{isBookmarked ? '★ Guardado' : '☆ Guardar'}</button></div></section>
 <section className="preview-card">
   <div className="card-heading">
     <span><i className={live ? 'dot green' : 'dot inactive'} /> LIVE</span>
     <span className="output-info" role="status">
       <span className="output-status">{outputStatus}</span>
       {monitorName && <span className="live-monitor" title={monitorName}>{monitorName}</span>}
     </span>
   </div>
   <div className="slide-content live-content" aria-live="polite">
     {live && <Stage theme={theme} weight={settings.fontWeight} slide={live}/>} 
   </div>
 </section></div>
 <section className="reader"><div className="reader-heading"><div><div className="eyebrow">LECTURA</div><h2>{selected && title ? sermonReference(title, selected.sermonId) : 'Selecciona un sermón'}</h2></div>{selected && <label>Idioma <select value={selected.language} onChange={e => selectSlide({ ...selected, language: e.target.value })}>{languages.map(s => <option value={s.language} key={s.language}>{s.language.toUpperCase()}</option>)}</select></label>}</div>
 {selected ? <ReadingList paragraphs={paragraphs} selected={selected} part={currentPart} live={live}
   enabled={settings.splitEnabled} limit={settings.splitLimit} select={setSelected} send={sendDirect} /> : <p className="empty">Elige un sermón, un resultado o un marcador para ver sus párrafos.</p>}</section>
 <footer><span>↑ ↓ Preview</span><span>Enter o doble clic · Enviar a Live</span><span>← → Live</span><span>Esc · Finalizar</span></footer></main>
 {handle('themesWidth')}
 <div className="themes-pane" style={{width:widths.themesWidth}}>
   <ThemePanel book={book} weight={settings.fontWeight} manage={manageThemes} sample={preview}/>
 </div>
 </div>
 {displayOpen && <DisplayDialog book={book} chooseTheme={id=>manageThemes({type:'select',id})} settings={settings} save={saveSettings} close={() => setDisplayOpen(false)}
   displays={displays} open={async id => {
     await window.wmb.openProjection(id);
   }} />}
 {pluginOpen && settingsReady && <PluginPanel settings={settings} save={saveSettings} close={() => setPluginOpen(false)} />}</div>;
}
const isProjection = location.hash === '#projection';
// Chromium's window.close() can bypass BrowserWindow's cancelable close event.
if (!isProjection) window.close = () => window.wmb.requestControlClose();
createRoot(document.getElementById('root')!).render(isProjection ? <Projection /> : <App />);
