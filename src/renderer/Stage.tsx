import React, { memo, useLayoutEffect, useRef } from 'react';
import type { FontWeight, Slide } from '../shared/contracts.cjs';
import type { Decoration, PublicTheme, Texture } from '../shared/themes.cjs';
import './stage.css';
import { sermonReference } from '../shared/reference.cjs';

export const sampleSlide:Slide = {
  sermonId:'WMB',language:'es',position:0,title:'Project WMB',
  text:'Font test\nAa Bb Cc Çç Xx Yy Zz\n1 2 3 4 5 6 7 8 9 0\nÁá Éé Íí Óó Úú Ññ Üü'
};
const demo = {...sampleSlide,text:'La fe es la sustancia',title:'Project WMB'};

function texture(kind:Texture, color:string) {
  switch (kind) {
    case 'metal': return 'linear-gradient(165deg,'+color+',#fffbde 34%,'+color+' 50%,#ac8042 86%,'+color+')';
    case 'silk': return 'linear-gradient(135deg,'+color+',color-mix(in srgb,'+color+' 55%,#7c77d3),'+color+')';
    case 'grain': return 'radial-gradient(#8886 .6px,transparent .9px) 0 0/3px 3px,'+color;
    case 'stripe': return 'repeating-linear-gradient(125deg,transparent 0 3px,#8885 3px 5px),'+color;
    default: return color;
  }
}

function Landscape({theme:t}:{theme:PublicTheme}) {
  const mountain = !t.image && ['sierra','dawn','forest'].includes(t.wallpaper);
  return <div className={'wallpaper paper-'+(t.image?'plain':t.wallpaper)} style={{
    opacity:t.opacity/100,backgroundImage:t.image?'url("'+t.image+'")':undefined,
    backgroundSize:t.image ? ({cover:'cover',contain:'contain',tile:'auto 30%',stretch:'100% 100%'})[t.fit]:undefined,
    backgroundRepeat:t.fit==='tile'?'repeat':'no-repeat'
  }}>
    {mountain && <svg viewBox="0 0 600 320" preserveAspectRatio="none" aria-hidden="true">
      <circle cx="429" cy="130" r="48" fill="#fff2c1" opacity=".36"/>
      <path fill="currentColor" opacity=".32" d="M0 200 90 127 120 148 147 136 258 211 311 181 332 186 452 104 490 135 533 109 600 181V320H0Z"/>
      <path fill="currentColor" opacity=".62" d="M0 131 89 164 135 195 204 181 324 231 389 201 404 203 515 158 600 125V320H0Z"/>
      <path fill="currentColor" d="M0 223Q88 184 220 247T600 191V320H0Z"/>
    </svg>}
  </div>;
}

// Measure the actual glyph lines after fitting. Background and outline can independently
// follow the text lines or the whole paragraph without changing its wrapping.
function decorate(layer:HTMLElement, paragraph:HTMLElement, t:PublicTheme, unit:number) {
  layer.replaceChildren();
  if (!t.box.enabled && !t.border.enabled) return;
  const origin = layer.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  const lines = Array.from(range.getClientRects()).filter(r=>r.width>0);
  if (!lines.length) return;
  const box = range.getBoundingClientRect();
  function paint(d:Decoration, stroke:number) {
    if (!d.enabled) return;
    for (const rect of d.type==='lines'?lines:[box]) {
      const shape = document.createElement('div');
      const gap = (d.margin+stroke)*unit;
      Object.assign(shape.style,{
        left:rect.left-origin.left-gap+'px',top:rect.top-origin.top-gap+'px',
        width:rect.width+gap*2+'px',height:rect.height+gap*2+'px',
        borderRadius:d.radius*unit+'px',background:texture(d.texture,d.color),opacity:d.opacity/100
      });
      if (stroke) {
        shape.style.padding=Math.max(.6,stroke*unit)+'px';
        shape.className='outline';
      }
      layer.append(shape);
    }
  }
  paint(t.box,0);
  paint(t.border,t.border.width);
}

type Props = {theme:PublicTheme; weight:FontWeight; slide?:Slide; miniature?:boolean; animate?:boolean};
export const Stage = memo(function Stage({theme:t,weight,slide=demo,miniature=false,animate=false}:Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const layers = useRef<HTMLDivElement>(null);
  const p = useRef<HTMLParagraphElement>(null);
  const ref = sermonReference(slide.title, slide.sermonId);
  const text = t.wrap==='normal' || t.wrap==='single' ? slide.text.replace(/\s*\n\s*/g,' ') : slide.text;
  useLayoutEffect(()=>{
    const frame=viewport.current!, room=area.current!, content=copy.current!, line=p.current!, layer=layers.current!;
    function fit() {
      const w=frame.clientWidth, h=frame.clientHeight;
      if (!w || !h) return;
      const unit = Math.min(w/1920,h/1080);
      const pad = Math.max(t.box.enabled?t.box.margin:0,t.border.enabled?t.border.margin+t.border.width:0,t.strokeWidth);
      room.style.inset = [t.top*h/100,t.right*w/100,t.bottom*h/100,t.left*w/100].map(n=>n+pad*unit+'px').join(' ');
      const fx:string[]=[];
      if(t.soften) fx.push('blur('+t.soften*unit+'px)');
      if(t.glow) fx.push('drop-shadow(0 0 '+t.glow*unit+'px '+t.glowColor+')');
      if(t.shadow) fx.push('drop-shadow('+[t.offsetX,t.offsetY,t.blur].map(v=>v*unit+'px').join(' ')+' '+t.shadowColor+')');
      line.style.filter=fx.join(' ') || 'none';
      line.style.webkitTextStrokeWidth=t.strokeWidth*unit+'px';
      const initial = Math.min(h,w*.95)*t.scale/100;
      const glyphs = document.createRange();
      glyphs.selectNodeContents(line);
      const fits = (px:number)=>{
        content.style.fontSize=px+'px';
        // Right-aligned, non-wrapping text can overflow to the left without growing scrollWidth.
        return content.scrollWidth<=room.clientWidth && content.getBoundingClientRect().height<=room.clientHeight+.1 &&
          (t.wrap!=='single' || glyphs.getBoundingClientRect().width<=room.clientWidth);
      };
      if (!fits(initial) && t.autoFit) {
        let lo=0,hi=initial;
        for(let i=0;i<12;i++) {
          const mid=(lo+hi)/2;
          if(fits(mid)) lo=mid; else hi=mid;
        }
        content.style.fontSize=lo+'px';
      }
      decorate(layer,line,t,unit);
    }
    fit();
    const observer=new ResizeObserver(fit);
    observer.observe(frame);
    document.fonts.addEventListener('loadingdone',fit);
    return ()=>{ observer.disconnect(); document.fonts.removeEventListener('loadingdone',fit); };
  },[t,slide,weight]);
  useLayoutEffect(()=>{
    if(!animate || t.transition==='none' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = area.current!.animate([{opacity:0,transform:t.transition==='rise'?'translateY(3%)':'none'},{opacity:1,transform:'none'}],
      {duration:t.duration,easing:'ease-out'});
    return ()=>animation.cancel();
  },[slide,animate,t.transition,t.duration]);
  const reference = t.reference!=='hidden' && <small style={{fontSize:t.refScale+'%',color:t.refColor}}>{ref}</small>;
  return <div className={'wmb-stage'+(miniature?' miniature':'')}>
    <div ref={viewport} className={'wmb-scene ratio-'+t.ratio} style={{backgroundColor:t.background}}>
      <Landscape theme={t}/>
      <div className="scene-area" ref={area} style={{justifyContent:({middle:'center',top:'flex-start',bottom:'flex-end'})[t.vertical]}}>
        <div ref={layers} className="scene-layers" aria-hidden="true"/>
        <div className="scene-copy" ref={copy} style={{
          fontFamily:'"'+t.font+'", sans-serif',fontWeight:t.bold?Math.max(700,weight):weight,
          textAlign:t.horizontal,color:t.color,fontStyle:t.italic?'italic':'normal'
        }}>
          {t.reference==='top' && reference}
          <p ref={p} style={{lineHeight:t.lineHeight/100, letterSpacing:t.spacing/100+'em',
            textTransform:t.uppercase?'uppercase':'none',whiteSpace:t.wrap==='single'?'nowrap':'pre-wrap',
            textWrapStyle:t.wrap==='balance'?'balance':'auto',
            WebkitTextStrokeColor:t.stroke,
            ...(t.fill!=='solid'?{background:texture(t.fill,t.color),backgroundClip:'text',WebkitTextFillColor:'transparent'}:{})
          }}>{text}</p>
          {t.reference==='bottom' && reference}
          {t.extra && <small style={{fontSize:t.refScale+'%',color:t.refColor}}>{t.extra}</small>}
        </div>
      </div>
    </div>
  </div>;
});
