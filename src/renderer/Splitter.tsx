import React, { useRef, useState, useSyncExternalStore } from 'react';
import type { Settings } from '../shared/contracts.cjs';
import { columns, minimum, type Column, type Widths } from '../shared/columns.cjs';

const labels: Record<Column,string> = {
  sidebarWidth:'Biblioteca y Lectura',previewWidth:'Lectura y Preview / Live',themesWidth:'Preview / Live y Temas'
};
function watchWindow(resize:()=>void) {
  window.addEventListener('resize',resize);
  return ()=>window.removeEventListener('resize',resize);
}
export function useColumns(settings:Settings, update:(change:Partial<Settings>)=>void) {
  const width = useSyncExternalStore(watchWindow,()=>window.innerWidth);
  const [draft,setDraft] = useState<Widths>();
  const {widths,max}=columns(draft??settings,settings.sidebarCollapsed,width);
  const handle = (column:Column)=><Splitter column={column} widths={widths} max={max(column)}
    preview={setDraft} commit={next=>{setDraft(undefined);update(next);}}/>;
  return {widths,handle};
}

function Splitter({column,widths,max,preview,commit}:{
  column:Column; widths:Widths; max:number; preview:(widths?:Widths)=>void; commit:(widths:Widths)=>void;
}) {
  const drag = useRef<{x:number; start:Widths;}|null>(null);
  const min=minimum[column], sign=column==='sidebarWidth'?1:-1;
  const adjust=(from:Widths,delta:number)=>({...from,[column]:Math.round(Math.min(max,Math.max(min,from[column]+delta*sign)))});
  return <div className={'resize-handle split-'+column} role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label={'Ajustar '+labels[column]} aria-valuemin={min} aria-valuemax={max} aria-valuenow={widths[column]}
    onPointerDown={e=>{
      if (e.button!==0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={x:e.clientX,start:widths};
    }}
    onPointerMove={e=>{if(drag.current) preview(adjust(drag.current.start,e.clientX-drag.current.x));}}
    onPointerUp={e=>{
      if(!drag.current) return;
      commit(adjust(drag.current.start,e.clientX-drag.current.x));
      drag.current=null;
    }}
    onLostPointerCapture={()=>{if(drag.current){drag.current=null;preview();}}}
    onKeyDown={e=>{
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();
      if (e.key==='Home'||e.key==='End') commit({...widths,[column]:e.key==='Home'?min:max});
      else commit(adjust(widths,(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:10)));
    }}/>;
}
