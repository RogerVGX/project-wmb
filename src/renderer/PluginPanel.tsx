import React, { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import type { PluginStatus, Settings, ViewName } from '../shared/contracts.cjs';
import { labels, presets, routes, views } from '../shared/display.cjs';

type Props = { settings: Settings; save: (next: Settings) => Promise<void>; close: () => void };

const paths = {
  signal: 'M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  copy: 'M8 8h12v13H8zM4 16H3V3h12v1',
  qr: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15v3h3v3M21 15v1M14 21h1M21 20v1',
  code: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  close: 'M6 6l12 12M6 18 18 6',
  maximize: 'M4 4h16v16H4z',
  restore: 'M4 8h12v12H4zM8 5V4h12v12h-1',
  arrow: 'M9 5l7 7-7 7'
};
function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

function Qr({ url }: { url: string }) {
  const src = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    return code.createDataURL(5);
  }, [url]);
  return <img src={src} alt={'QR ' + url} />;
}

export function PluginPanel({ settings, save, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<PluginStatus | null>(null);
  const [host, setHost] = useState(settings.pluginHost);
  const [port, setPort] = useState(String(settings.pluginPort));
  const [interval, setIntervalMs] = useState(String(settings.pluginInterval));
  const [tab, setTab] = useState<'main' | 'settings'>('main');
  const [editor, setEditor] = useState<ViewName | null>(null);
  const [draft, setDraft] = useState(settings.viewCss);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<ViewName | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [maximize, setMaximize] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    let active = true;
    const poll = () => void window.wmb.pluginStatus().then(s => {
      if (active) setStatus(s);
    }).catch(e => { if (active) setError(String(e)); });
    poll();
    const id = setInterval(poll, 1500);
    return () => { active = false; clearInterval(id); };
  }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  const running = !!status?.running;
  const address = host.trim();
  const urlHost = address.includes(':') && !address.startsWith('[') ? '[' + address + ']' : address;
  const url = (v: ViewName) => status?.running ? status.urls[v] : 'http://' + urlHost + ':' + port + '/view/' + routes[v];
  const copy = (v: ViewName) => void run(async () => {
    await navigator.clipboard.writeText(url(v));
    setMessage(labels[v] + ' · URL copiada');
  });
  const refresh = () => {
    if (!editor) return;
    void run(async () => {
      await save({ ...settings, viewCss: { ...settings.viewCss, [editor]: draft[editor] } });
      setMessage('CSS guardado · Páginas actualizadas');
    });
  };
  function dismiss() {
    if (editor) { setEditor(null); setMessage(''); setError(''); }
    else close();
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape' || (event.key === 'F5' && editor)) {
        event.preventDefault();
        if (event.repeat) return;
        if (event.key === 'Escape') dismiss();
        else refresh();
      }
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  function openCss(view: ViewName) {
    setMessage('');
    setError('');
    setEditor(view);
    setQr(null);
  }
  function saveServer(start: boolean) {
    void run(async () => {
      if (!address || !Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535)
        throw new Error('Escribe una dirección y un puerto entre 1 y 65535.');
      await save({ ...settings, pluginHost: address, pluginPort: Number(port) });
      if (start) setStatus(await window.wmb.pluginStart(address, Number(port)));
      else setMessage('Configuración guardada');
    });
  }

  const serverFields = <div className="server-fields">
    <label>Dirección <input maxLength={255} disabled={running} value={host} onChange={e => setHost(e.target.value)} /></label>
    <label>Puerto <input type="number" min="1" max="65535" disabled={running} value={port} onChange={e => setPort(e.target.value)} /></label>
    {running ? <button disabled={busy} onClick={() => void run(async () => setStatus(await window.wmb.pluginStop()))}>Detener servidor</button>
      : <button className="accent" disabled={busy} onClick={() => saveServer(true)}>Iniciar servidor</button>}
  </div>;
  const auto = <label><input type="checkbox" checked={settings.pluginAutoStart} disabled={busy}
    onChange={e => void run(() => save({ ...settings, pluginAutoStart: e.target.checked }))} />Iniciar servidor al abrir WMB</label>;

  return <dialog ref={dialog} className={'plugin-panel' + (editor ? ' editing' : '') + (maximize ? ' maximized' : '')}
    aria-labelledby="plugin-title" onCancel={e => { e.preventDefault(); dismiss(); }}>
    <div className="plugin-caption">
      <span className="plugin-mark"><Icon name={editor ? 'code' : 'signal'} /></span>
      <h2 id="plugin-title">{editor ? 'Custom CSS · ' + labels[editor] : 'Plugin OBS'}</h2>
      <button aria-label={maximize ? 'Restaurar' : 'Maximizar'} onClick={() => setMaximize(!maximize)}><Icon name={maximize ? 'restore' : 'maximize'} /></button>
      <button aria-label="Cerrar" onClick={dismiss}><Icon name="close" /></button>
    </div>
    {editor ? <div className="css-editor">
      <div className="editor-heading">
        <strong>/view/{routes[editor]}</strong>
        <button onClick={() => setDraft({ ...draft, [editor]: presets[editor] })}>Restaurar preset</button>
      </div>
      <div className="css-guide">Selectores <code>body · #stage · #content · #text · #title</code></div>
      <textarea key={editor} aria-label={'CSS ' + labels[editor]} autoFocus wrap="off" spellCheck={false}
        value={draft[editor]} onChange={e => { setMessage(''); setDraft({ ...draft, [editor]: e.target.value }); }} />
      <div className="plugin-actions"><button onClick={dismiss}>Volver</button>
        <button className="accent" disabled={busy} onClick={refresh}>Guardar y actualizar · F5</button>
        {settings.viewCss[editor] !== draft[editor] && <small>Cambios sin guardar</small>}
      </div>
    </div> : <>
      <nav aria-label="Plugin sections">{(['main','settings'] as const).map(t =>
        <button key={t} aria-pressed={tab === t} onClick={() => { setTab(t); setMessage(''); setError(''); }}>
          {t === 'main' ? 'Main' : 'Settings'}
        </button>)}</nav>
      {tab === 'main' ? <div className="plugin-main">
        {serverFields}
        <h3>Fuentes de navegador</h3>
        <div className="source-links">
          {views.map(v => <div className="source" key={v}>
            <span>{labels[v]}</span>
            <button className="link url" title="Copiar URL" onClick={() => copy(v)}>{url(v)}</button>
            <button className="copy" aria-label={`Copiar URL de ${labels[v]}`} title="Copiar URL" onClick={() => copy(v)}><Icon name="copy" /></button>
            <button className="mini-qr" title={'QR ' + labels[v]} aria-label={'QR ' + labels[v]} aria-expanded={qr === v} onClick={() => setQr(qr === v ? null : v)}><Icon name="qr" /></button>
          </div>)}
        </div>
        {qr && <button className="qr-large" onClick={() => setQr(null)}><Qr url={url(qr)}/>{labels[qr]} · {url(qr)}</button>}
        <button className="link optional" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><Icon name="arrow" />Opciones de conexión</button>
        {expanded && <div className="optional-details">En OBS usa una fuente de navegador de 1920 × 1080. Elige el fondo en Configuración de visualización.
          <br/>Enlaces anteriores · /view/standard → HTML 2 · /view/text-aux-control → HTML 3</div>}
        <div className="custom-box">
          <h3>Custom CSS</h3>
          <div>{views.map(v => <button key={v} onClick={() => openCss(v)}><Icon name="code" />{labels[v]}</button>)}</div>
        </div>
        <div className="plugin-options">{auto}
          <label>Actualizar cada <input type="number" min="50" max="10000" value={interval}
            onChange={e => setIntervalMs(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            onBlur={() => { if (Number(interval) !== settings.pluginInterval) void run(() => save({ ...settings, pluginInterval: Number(interval) })); }} /> ms</label>
        </div>
      </div> : <div className="plugin-config-page">
        <fieldset><legend>Servidor</legend>{serverFields}
          <button disabled={busy || running} onClick={() => saveServer(false)}>Guardar dirección y puerto</button>
        </fieldset>
        <fieldset><legend>Presentación</legend>
          {views.map(v => <div key={v} className="layout-option"><span>{labels[v]}</span>
            <button onClick={() => openCss(v)}>Custom CSS</button></div>)}
        </fieldset>
        <div className="plugin-columns"><fieldset><legend>Tools</legend>
          <button onClick={() => void run(async () => { await save(settings); setMessage('Páginas actualizadas'); })}>Actualizar páginas</button>
          <button onClick={() => void run(async () => { await navigator.clipboard.writeText(views.map(url).join('\n')); setMessage('URLs copiadas'); })}>Copiar todas las URLs</button>
        </fieldset><fieldset><legend>Settings</legend>{auto}</fieldset></div>
      </div>}
    </>}
    <div className="plugin-foot">
      <strong className={running ? 'running' : ''}>{running ? 'Servidor activo · ' + status?.clients + ' conexiones' : 'Servidor detenido'}</strong>
      <span role={error ? 'alert' : 'status'}>{error || message}</span>
    </div>
  </dialog>;
}
