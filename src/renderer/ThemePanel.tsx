import React, { useEffect, useRef, useState } from 'react';
import type { FontWeight, Slide } from '../shared/contracts.cjs';
import { blankTheme, type PublicTheme, type ThemeBook, type ThemeCommand, type ThemeOperation, type ThemeReply } from '../shared/themes.cjs';
import { Stage } from './Stage';
import { ThemeEditor } from './ThemeEditor';

type Manage = (operation:ThemeOperation)=>Promise<ThemeReply>;
type Batch = 'export'|'delete';
const normalize = (s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const commands: [ThemeCommand,string][] = [
  ['open','Abrir…'],['import','Importar en lote…'],['save-file','Guardar tema actual…'],
  ['export','Exportar en lote…'],['delete','Eliminar en lote…']
];

function BatchDialog({action,book,run,close}:{
  action:Batch; book:ThemeBook; run:(ids:string[])=>Promise<void>; close:()=>void
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ids,select]=useState<string[]>([]);
  const [confirming,confirm]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const remove=action==='delete';
  useEffect(()=>{ref.current?.showModal();},[]);
  async function submit() {
    if (remove && !confirming) {confirm(true);return;}
    setBusy(true);
    try { await run(ids);close(); } catch(e) {setError(String(e));setBusy(false);}
  }
  const all = ids.length===book.themes.length;
  return <dialog ref={ref} aria-label="Operación por lote" className="theme-dialog theme-batch"
    onCancel={e=>{e.preventDefault();if(!busy) close();}}>
    <h2>{confirming?'Confirmar eliminación':remove?'Eliminar temas':'Exportar temas'}</h2>
    {confirming ? <p>Se eliminarán estos temas del perfil{ids.includes(book.active)?' y se activará el primero disponible':''}. Esta acción no se puede deshacer.</p>
      : <label><input type="checkbox" checked={all} onChange={()=>select(all?[]:book.themes.map(t=>t.id))}/> Seleccionar todos</label>}
    <div className="batch-list">
      {book.themes.filter(t=>!confirming || ids.includes(t.id)).map(t=><label key={t.id}>
        {!confirming && <input type="checkbox" checked={ids.includes(t.id)} onChange={e=>select(e.target.checked?[...ids,t.id]:ids.filter(id=>id!==t.id))}/>}
        {t.name}{t.id===book.active?' · Activo':''}
      </label>)}
    </div>
    {remove && all && <p role="alert">Conserva al menos un tema.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions">
      <button onClick={close} disabled={busy}>Cancelar</button>
      <button className={remove?'danger':'primary-action'} disabled={busy || !ids.length || (remove && all)}
        onClick={()=>void submit()}>{confirming?'Eliminar definitivamente':remove?'Revisar selección':'Exportar'} ({ids.length})</button>
    </div>
  </dialog>;
}

export function ThemePanel({book,weight,manage,sample}:{
  book:ThemeBook; weight:FontWeight; manage:Manage; sample?:Slide;
}) {
  const [filter,search]=useState('');
  const [menu,showMenu]=useState(false);
  const [draft,edit]=useState<PublicTheme|null>(null);
  const [batch,setBatch]=useState<Batch|null>(null);
  const [message,notify]=useState('');
  const [errors,report]=useState<string[]>([]);
  const trigger=useRef<HTMLDivElement>(null);
  const clickTimer=useRef<number|undefined>(undefined);
  const current = book.themes.find(t=>t.id===book.active)!;
  const query = normalize(filter.trim());
  const rows = query ? book.themes.filter(t=>normalize(t.name+' '+t.tags).includes(query)) : book.themes;
  const reset=()=>{notify('');report([]);};
  async function run(op:ThemeOperation) {
    reset();
    const reply = await manage(op);
    if(reply.message) notify(reply.message);
    if(reply.errors) report(reply.errors);
    if(reply.book && op.type!=='select') search('');
  }
  const fail = (e:unknown)=>report([String(e)]);
  const command=(type:ThemeCommand)=>{
    showMenu(false);
    if(document.querySelector('dialog[open]')) return;
    if(type==='export'||type==='delete') setBatch(type);
    else void run({type}).catch(fail);
  };
  useEffect(()=>window.wmb.onThemeCommand(command));
  useEffect(()=>{
    document.querySelector('.theme-tile[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  },[book.active]);
  useEffect(()=>{
    const outside=(e:PointerEvent)=>{ if (!trigger.current?.contains(e.target as Node)) showMenu(false); };
    document.addEventListener('pointerdown',outside);
    return ()=>{document.removeEventListener('pointerdown',outside);window.clearTimeout(clickTimer.current);};
  },[]);
  function create(copy:boolean) {
    showMenu(false);
    edit({...copy?current:blankTheme(),id:crypto.randomUUID(),name:copy?(current.name+' · Copia').slice(0,80):'Nuevo tema'});
  }
  return <section className="themes" aria-label="Temas">
    <div className="themes-title">
      <h2>Temas</h2>
      <div className="theme-trigger" ref={trigger} onKeyDown={e=>{if(e.key==='Escape') showMenu(false);}}>
        <button aria-label="Opciones de temas" aria-expanded={menu} onClick={()=>showMenu(!menu)}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
            {[4,9,14].map(y=><circle key={y} cx="9" cy={y} r="1.45"/>)}
          </svg>
        </button>
        {menu && <div className="theme-menu">
          <button onClick={()=>create(false)}>Nuevo tema</button>
          <button onClick={()=>{showMenu(false); edit(current);}}>Editar tema activo</button>
          <button onClick={()=>create(true)}>Duplicar tema</button>
          {commands.map(([key,name])=><button key={key} onClick={()=>command(key)}>{name}</button>)}
        </div>}
      </div>
    </div>
    <label className="search-label theme-search">
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <input type="search" placeholder="Buscar…" aria-label="Buscar temas o etiquetas" value={filter} onChange={e=>search(e.target.value)}/>
    </label>
    {(message || errors.length>0) && <div role="status" className="theme-message">
      <button aria-label="Descartar informe" onClick={reset}>×</button>{message}
      {errors.map((e,i)=><p key={i} role="alert">{e}</p>)}
    </div>}
    <div className="theme-list">
      {rows.length===0 && <p className="empty">Sin resultados.</p>}
      {rows.map(t=><button key={t.id} className="theme-tile" aria-pressed={t.id===book.active}
        aria-label={t.name} title={t.name+' · Doble clic para editar'}
        onClick={e=>{
          window.clearTimeout(clickTimer.current);
          if(t.id===book.active || e.detail>1) return;
          const pick=()=>void run({type:'select',id:t.id}).catch(fail);
          if(e.detail===0) pick(); else clickTimer.current=window.setTimeout(pick,220);
        }}
        onDoubleClick={()=>{window.clearTimeout(clickTimer.current);edit(t);}}
        onKeyDown={e=>{if(e.key==='F2'){e.preventDefault();edit(t);}}}>
        <div className="thumbnail" aria-hidden="true"><Stage theme={t} weight={weight} miniature/></div>
        <span>{t.name}</span>
      </button>)}
    </div>
    {draft && <ThemeEditor theme={draft} weight={weight} sample={sample} close={()=>edit(null)} save={theme=>run({type:'save',theme})}/>}
    {batch && <BatchDialog action={batch} book={book} close={()=>setBatch(null)} run={ids=>run({type:batch,ids})}/>}
  </section>;
}
