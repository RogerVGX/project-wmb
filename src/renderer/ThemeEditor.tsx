import React, { useEffect, useRef, useState } from 'react';
import type { FontWeight, Slide } from '../shared/contracts.cjs';
import { backdrops, textures, themeFonts, type PublicTheme, type Decoration } from '../shared/themes.cjs';
import { encodeImage } from './image';
import { Stage, sampleSlide } from './Stage';

const tabs = ['Fuente / Alinear','Efecto','Color de fondo','Contorno','Configuraciones','Visualización'];
const texturesEs = ['Color','Seda','Metal','Grano','Rayas'];
const backgroundNames = ['Color sólido','Amanecer','Cordillera','Bosque','Luz dorada','Aurora','Pergamino','Terciopelo'];

function NumberField({label,value,limit,min=0,change,step=1}:{
  label:string; value:number; limit:number; min?:number; change:(n:number)=>void; step?:number;
}) {
  const [draft,setDraft] = useState(String(value));
  useEffect(()=>setDraft(String(value)),[value]);
  return <label>{label}
    <input type="number" min={min} max={limit} step={step} value={draft} onBlur={()=>setDraft(String(value))}
      onChange={e=>{
        const n=e.target.valueAsNumber;
        setDraft(e.target.value);
        if (Number.isFinite(n) && n>=min && n<=limit) change(n);
      }} />
  </label>;
}

function choice<T extends string>(label:string,value:T,change:(value:T)=>void, values:readonly T[], names:readonly string[]=values) {
  return <label>{label}<select value={value} onChange={e=>change(e.target.value as T)}>
    {values.map((v,i)=><option key={v} value={v}>{names[i]}</option>)}
  </select></label>;
}
function color(label:string, value:string,change:(s:string)=>void) {
  return <label>{label}<input type="color" value={value} onChange={e=>change(e.target.value)}/></label>;
}
function check(label:string,value:boolean,change:(b:boolean)=>void) {
  return <label className="theme-check"><input type="checkbox" checked={value} onChange={e=>change(e.target.checked)}/>{label}</label>;
}
function DecorationTools({value:d,update,width,changeWidth}:{
  value:Decoration;update:(value:Decoration)=>void;width?:number;changeWidth?:(n:number)=>void
}) {
  const set=(p:Partial<Decoration>)=>update({...d,...p});
  return <>
    {check(width?'Activar contorno':'Activar fondo',d.enabled,enabled=>set({enabled}))}
    {color('Color',d.color,color=>set({color}))}
    <NumberField label="Opacidad %" value={d.opacity} limit={100} change={opacity=>set({opacity})}/>
    {changeWidth && <NumberField label="Ancho" value={width!} min={1} limit={24} change={changeWidth}/>}
    <NumberField label="Margen" value={d.margin} limit={70} change={margin=>set({margin})}/>
    <NumberField label="Esquinas" value={d.radius} limit={90} change={radius=>set({radius})}/>
    {choice('Tipo',d.type,type=>set({type}),['lines','box'],['Líneas','Caja'])}
    {choice('Textura',d.texture,texture=>set({texture}),textures,texturesEs)}
  </>;
}

type Props = {
  theme:PublicTheme; weight:FontWeight; sample?:Slide;
  save:(theme:PublicTheme)=>Promise<void>; close:()=>void;
};

export function ThemeEditor({theme,weight,sample,save,close}:Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [t,setDraft] = useState(theme);
  const [tab,setTab] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [advanced,setAdvanced] = useState(false);
  const [example,setExample] = useState(false);
  const [replay,setReplay] = useState(0);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const set=(p:Partial<PublicTheme>)=>setDraft(old=>({...old,...p}));
  function number(key:keyof PublicTheme,label:string,limit:number,min=0,step=1) {
    return <NumberField key={key} label={label} value={t[key] as number} min={min} limit={limit} step={step} change={n=>set({[key]:n})}/>;
  }
  async function pick(file:File) {
    setBusy(true);setError('');
    try { set({image:await encodeImage(file,'webp')}); }
    catch { setError('No se pudo cargar la imagen. Elige otro fondo JPG, PNG o WebP.'); }
    finally { setBusy(false); }
  }
  async function submit() {
    if (busy || !t.name.trim()) return;
    setBusy(true);setError('');
    try { await save(t); close(); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  const sheet = [
    <>
      {choice('Fuente',t.font,font=>set({font}),themeFonts)}
      {color('Color',t.color,color=>set({color}))}
      {number('scale','Tamaño %',30,1,.5)}
      <div className="type-buttons">
        <button title="Negrita" aria-label="Negrita" aria-pressed={t.bold} onClick={()=>set({bold:!t.bold})}><b>N</b></button>
        <button title="Cursiva" aria-label="Cursiva" aria-pressed={t.italic} onClick={()=>set({italic:!t.italic})}><i>K</i></button>
      </div>
      {number('lineHeight','Interlineado %',250,100)}
      {number('spacing','Espaciado %',30,-3)}
      {choice('Horizontal',t.horizontal,horizontal=>set({horizontal}),['left','center','right','justify'],['Izquierda','Centro','Derecha','Justificar'])}
      {choice('Vertical',t.vertical,vertical=>set({vertical}),['top','middle','bottom'],['Arriba','Medio','Abajo'])}
      <div className="editor-margins"><span>Márgenes %</span>
        {number('top','Superior',35)}{number('right','Derecho',35)}
        {number('bottom','Inferior',35)}{number('left','Izquierdo',35)}
      </div>
    </>,
    <>
      {color('Contorno',t.stroke,stroke=>set({stroke}))}{number('strokeWidth','Grosor',20,0,.5)}
      {color('Luz',t.glowColor,glowColor=>set({glowColor}))}{number('glow','Brillo',80)}
      {number('soften','Desenfoque',20,0,.5)}
      {choice('Relleno',t.fill,fill=>set({fill}),textures,texturesEs)}
      <div className="editor-margins">
        {check('Sombra',t.shadow,shadow=>set({shadow}))}
        {color('Color',t.shadowColor,shadowColor=>set({shadowColor}))}
        {number('offsetX','Desplazar X',60,-60)}{number('offsetY','Desplazar Y',60,-60)}{number('blur','Suavidad',80)}
      </div>
    </>,
    <DecorationTools value={t.box} update={box=>set({box})}/>,
    <DecorationTools value={t.border} width={t.border.width} changeWidth={width=>set({border:{...t.border,width}})}
      update={v=>set({border:{...t.border,...v}})}/>,
    <>
      {check('Mayúsculas',t.uppercase,uppercase=>set({uppercase}))}
      {choice('Salto de línea',t.wrap,wrap=>set({wrap}),['preserve','normal','balance','single'],['Original','Automático','Equilibrado','Una línea'])}
      {choice('Referencia',t.reference,reference=>set({reference}),['top','bottom','hidden'],['Encima','Debajo','Oculta'])}
      <label className="extra-copy">Información adicional<input maxLength={240} value={t.extra} onChange={e=>set({extra:e.target.value})}/></label>
      <button aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>Configuraciones avanzadas {advanced?'−':'+'}</button>
      {advanced && <div className="editor-margins">
        {color('Referencia',t.refColor,refColor=>set({refColor}))}{number('refScale','Escala de referencia %',100,15)}
        {check('Ajustar texto al espacio',t.autoFit,autoFit=>set({autoFit}))}
      </div>}
    </>,
    <>
      {choice('Proporción',t.ratio,ratio=>set({ratio}),['screen','wide','standard'],['Pantalla completa','16:9','4:3'])}
      {choice('Transición',t.transition,transition=>set({transition}),['none','fade','rise'],['Instantánea','Fundido','Ascenso'])}
      {number('duration','Duración (ms)',2000,100,20)}
      <button onClick={()=>setReplay(replay+1)}>Probar transición</button>
      {check('Ajustar texto al espacio',t.autoFit,autoFit=>set({autoFit}))}
    </>
  ];
  return <dialog className="theme-dialog theme-editor" aria-label="Editor de temas" ref={dialog}
    onCancel={event=>{event.preventDefault(); if (!busy) close();}}>
    <div className="theme-dialog-bar">
      <h2>Editor de temas</h2>
      <label>Nombre del tema<input name="theme-name" value={t.name} maxLength={80} onChange={e=>set({name:e.target.value})}/></label>
      <label>Etiquetas<input name="theme-tags" value={t.tags} maxLength={240} placeholder="Separadas por comas" onChange={e=>set({tags:e.target.value})}/></label>
      <button disabled={busy} onClick={close}>Cancelar</button>
      <button disabled={busy || !t.name.trim()} className="primary-action" onClick={()=>void submit()}>Guardar</button>
    </div>
    <div className="theme-controls">
      <section className="backdrop-tools">
        <h3>Fondo de pantalla</h3>
        <label className="file-picker">Cambiar…<input type="file" disabled={busy} accept="image/jpeg,image/webp,image/png"
          onChange={e=>{const f=e.target.files?.[0];if(f) void pick(f);e.target.value='';}}/></label>
        {t.image ? <button onClick={()=>set({image:''})}>Quitar imagen</button> :
          choice('Fondo',t.wallpaper,wallpaper=>set({wallpaper}),backdrops,backgroundNames)}
        {choice('Ajuste',t.fit,fit=>set({fit}),['cover','stretch','contain','tile'],['Cubrir','Extender','Ajustar','Mosaico'])}
        {color('Color',t.background,background=>set({background}))}
        {number('opacity','Opacidad %',100)}
      </section>
      <div className="theme-sheets">
        <nav aria-label="Edición">{tabs.map((name,i)=><button key={name} aria-pressed={i===tab} onClick={()=>setTab(i)}>{name}</button>)}</nav>
        <section className="theme-fields" key={tab}>{sheet[tab]}</section>
      </div>
    </div>
    {error && <div className="alert" role="alert">{error}</div>}
    <div className="editor-stage">
      <Stage key={replay} theme={t} weight={weight} slide={example && sample?sample:sampleSlide} animate/>
    </div>
    <div className="theme-editor-foot">
      <span>Vista previa</span>
      <button aria-pressed={!example} onClick={()=>setExample(false)}>Font test</button>
      {sample && <button aria-pressed={example} onClick={()=>setExample(true)}>Párrafo seleccionado</button>}
      <span>Los cambios se aplican al guardar</span>
    </div>
  </dialog>;
}
