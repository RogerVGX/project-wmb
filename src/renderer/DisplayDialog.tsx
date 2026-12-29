import type { ThemeBook } from '../shared/themes.cjs';
import { Stage } from './Stage';
import { encodeImage } from './image';
import React, { useEffect, useRef, useState } from 'react';
import { colors, fonts, htmlDefaults, htmlWeight, views, labels, routes } from '../shared/display.cjs';
import type { DisplayInfo, FontWeight, HtmlOptions, Settings, ViewName } from '../shared/contracts.cjs';

type Props = {
  book: ThemeBook;
  chooseTheme: (id: string) => Promise<unknown>;
  settings: Settings;
  save: (value: Settings) => Promise<void>;
  close: () => void;
  displays: DisplayInfo[];
  open: (id: number) => Promise<void>;
};


function WeightSelect({ html, weight, change }: {
  html?: boolean; weight: FontWeight; change: (weight: FontWeight) => void;
}) {
  return <label>{html ? 'Peso de fuente · todas las vistas HTML' : 'Peso de fuente'}
    <select name={html ? 'pluginFontWeight' : 'fontWeight'} value={weight}
      onChange={e => change(Number(e.target.value) as FontWeight)}>
      {['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold'].map((name, i) =>
        <option key={name} value={400 + i * 100}>{name}</option>)}
    </select>
  </label>;
}

function General({ draft, update, settings, loading, setLoading }: {
  loading: boolean; setLoading: (loading: boolean) => void;
  draft: HtmlOptions; update: (options: HtmlOptions) => void; settings: Settings;
}) {
  const [error, setError] = useState('');
  const [color, background] = colors[settings.theme];
  const patch = (change: Partial<HtmlOptions>) => update({ ...draft, ...change });
  async function imageChange(format: HtmlOptions['format'], file?: File) {
    setLoading(true);
    setError('');
    try {
      const source = file ?? (draft.image ? await (await fetch(draft.image)).blob() : null);
      patch({ format, image: source ? await encodeImage(source, format) : '' });
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la imagen'); }
    finally { setLoading(false); }
  }
  return <fieldset className="general" disabled={loading}>
    <legend>General</legend>
    <div className="field-grid">
      <label>Color de fuente<input type="color" value={draft.color ?? color} onChange={e => patch({ color: e.target.value })} /></label>
      <label>Fondo de pantalla<input type="color" value={draft.background ?? background} onChange={e => patch({ background: e.target.value, transparent: false })} /></label>
      <label>Fuente<select value={draft.font} onChange={e => patch({ font: e.target.value })}>{fonts.map(f => <option key={f}>{f}</option>)}</select></label>
      <label>Altura de línea (%)<input type="number" min="100" max="250" required value={draft.lineHeight || ''} onChange={e => patch({ lineHeight: Number(e.target.value) })} /></label>
      <label>Alineación horizontal<select value={draft.horizontal} onChange={e => patch({ horizontal: e.target.value as HtmlOptions['horizontal'] })}>
        <option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option>
      </select></label>
      <label>Alineación vertical<select value={draft.vertical} onChange={e => patch({ vertical: e.target.value as HtmlOptions['vertical'] })}>
        <option value="top">Arriba</option><option value="middle">Medio</option><option value="bottom">Abajo</option>
      </select></label>
    </div>
    <div className="checks">
      <label><input type="checkbox" checked={draft.bold} onChange={e => patch({ bold: e.target.checked })} />Negrita</label>
      <label><input type="checkbox" checked={draft.transparent} onChange={e => patch({ transparent: e.target.checked })} />Fondo transparente</label>
      <label><input type="checkbox" checked={draft.noWrap} onChange={e => patch({ noWrap: e.target.checked })} />Bloquear ajuste de línea</label>
      <label><input type="checkbox" checked={draft.dataTag} onChange={e => patch({ dataTag: e.target.checked })} />Añadir HTML data tag</label>
    </div>
    <div className="image-row"><label>Imagen <select value={draft.format} onChange={e => void imageChange(e.target.value as HtmlOptions['format'])}>
      <option value="jpeg">JPG (estándar)</option><option value="png">PNG</option><option value="webp">WebP</option>
    </select></label>
    <label className="file-picker">Elegir fondo…<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
      const file = e.target.files?.[0];
      if (file) void imageChange(draft.format, file);
      e.target.value = '';
    }} /></label>
    {draft.image && <button type="button" onClick={() => patch({ image: '' })}>Quitar imagen</button>}
    {error && <span role="alert">{error}</span>}</div>
  </fieldset>;
}

export function DisplayDialog({ book, chooseTheme, settings, save, close, displays, open }: Props) {
  const [themeId, setThemeId] = useState(book.active);
  const publicTheme = book.themes.find(t => t.id === themeId) ?? book.themes[0];
  const monitor = displays.find(d => d.selected);
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<ViewName | 'public'>('public');
  const [draft, setDraft] = useState<Settings>(settings);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [color, bg] = colors[draft.theme];
  const options = tab === 'public' ? null : draft.html[tab];
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function apply(project?: number) {
    if (loading || busy) return;
    setBusy(true);
    try {
      await save(draft);
      if (themeId !== book.active) await chooseTheme(themeId);
      if (project !== undefined) await open(project);
      close();
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} aria-labelledby="display-title" className="display-dialog" onCancel={close}>
    <form onSubmit={e => { e.preventDefault(); void apply(); }}>
      <div className="dialog-bar"><h2 id="display-title">Configuración de visualización</h2><button type="button" aria-label="Cerrar" onClick={close}>×</button></div>
      <nav aria-label="Salidas" inert={loading || busy}>
        <button type="button" aria-pressed={tab === 'public'} onClick={() => setTab('public')}>Public</button>
        {views.map(v => <button type="button" key={v} aria-pressed={tab === v} onClick={() => setTab(v)}>{labels[v]}<small>view/{routes[v]}</small></button>)}
      </nav>
      <div className="display-body">
        {tab === 'public' ? <section className="public-settings">
          <div className="display-heading">
            <h3>Proyección en pantalla</h3>
            <button className="identify-displays" type="button" disabled={busy || !displays.length}
              title="Mostrar los números durante 3 segundos"
              onClick={() => void window.wmb.identifyDisplays().catch(() => setError('No se pudieron identificar las pantallas.'))}>
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4M7 21h10M10 9l2-2v6"/>
              </svg>
              Identificar pantallas
            </button>
          </div>
          <label>Monitor<select name="monitor" value={monitor?.id ?? ''} disabled={busy}
            onChange={e => void apply(e.target.value==='reopen' ? monitor?.id : Number(e.target.value))}>
            {!monitor && <option value="" disabled>Elegir pantalla…</option>}
            {displays.map((d,i) => <option key={d.id} value={d.id}>{i+1} · {d.label}{d.primary ? ' (principal)' : ''}</option>)}
            {monitor && !monitor.active && <option value="reopen">Proyectar ahora en {monitor.label}</option>}
          </select></label>
          <p>{!displays.some(d=>!d.primary) && 'No hay pantalla secundaria disponible. '}
            {monitor && !monitor.active ? 'El próximo envío a Live abrirá ' + monitor.label + '.' : 'Elige una pantalla para proyectar de inmediato.'} Esc finaliza la proyección.</p>
          <label>Tema<select name="publicTheme" value={themeId} onChange={e => setThemeId(e.target.value)}>
            {book.themes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
          <WeightSelect weight={draft.fontWeight} change={fontWeight => setDraft({ ...draft, fontWeight })} />
        </section> : <section>
          <h3>Configuraciones (HTML)</h3>
          <div className="html-weight">
            <WeightSelect html weight={draft.pluginFontWeight} change={pluginFontWeight => setDraft({ ...draft, pluginFontWeight })} />
          </div>
          <General key={tab} settings={draft} loading={loading} setLoading={setLoading} draft={draft.html[tab]} update={value => setDraft(prev => ({ ...prev, html: { ...prev.html, [tab]: value } }))} />
          <button type="button" disabled={loading} onClick={() => setDraft({ ...draft, html: { ...draft.html, [tab]: htmlDefaults(tab) } })}>Restablecer vista</button>
        </section>}
        <div className="sample-frame">{tab === 'public' ? <div className="sample public-sample" style={{ fontWeight: draft.fontWeight }}><Stage theme={publicTheme} weight={draft.fontWeight}/></div> : <div className="sample" style={{
          color: options?.color ?? color, backgroundColor: options?.transparent ? 'transparent' : options?.background ?? bg,
          backgroundImage: options?.image ? 'url(' + options.image + ')' : undefined,
          textAlign: options?.horizontal ?? 'center', fontFamily: options?.font,
          fontWeight: htmlWeight(draft, tab),
          lineHeight: (options?.lineHeight ?? 130) / 100,
          justifyContent: options?.vertical === 'top' ? 'flex-start' : options?.vertical === 'bottom' ? 'flex-end' : 'center'
        }}><div>{options?.noWrap ? 'Una sola línea' : 'Así se verá el texto del sermón'}</div><small>Project WMB</small></div>}</div>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" onClick={close}>Cancelar</button><button className="accept" disabled={busy || loading}>Guardar cambios</button></div>
    </form>
  </dialog>;
}
