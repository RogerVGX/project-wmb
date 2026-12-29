import type { Theme } from './contracts.cjs';

export const textures = ['solid','silk','metal','grain','stripe'] as const;
export const backdrops = ['plain','dawn','sierra','forest','gold','aurora','paper','velvet'] as const;
export const themeFonts = ['Segoe UI','Arial','Georgia','Cambria','Calibri','Verdana','Tahoma','Trebuchet MS','Times New Roman','Palatino Linotype','Consolas','Impact','Montserrat','Poppins'];
export type Texture = typeof textures[number];
export type Decoration = {
  enabled: boolean; color: string; opacity: number; margin: number; radius: number;
  type: 'lines' | 'box'; texture: Texture;
};
export type PublicTheme = {
  id: string; name: string; tags: string;
  wallpaper: typeof backdrops[number]; image: string; fit: 'cover' | 'contain' | 'stretch' | 'tile';
  opacity: number; background: string;
  font: string; color: string; scale: number; bold: boolean; italic: boolean;
  lineHeight: number; spacing: number; horizontal: 'left' | 'center' | 'right' | 'justify';
  vertical: 'top' | 'middle' | 'bottom'; top: number; right: number; bottom: number; left: number;
  stroke: string; strokeWidth: number; glow: number; glowColor: string;
  shadow: boolean; shadowColor: string; offsetX: number; offsetY: number; blur: number;
  fill: Texture; soften:number; box: Decoration; border: Decoration & { width: number };
  uppercase: boolean; wrap: 'normal' | 'preserve' | 'single' | 'balance';
  reference: 'bottom' | 'top' | 'hidden'; details: 'full' | 'title' | 'number';
  extra: string; refScale: number; refColor: string; autoFit: boolean;
  ratio: 'screen' | 'wide' | 'standard'; transition: 'none' | 'fade' | 'rise'; duration: number;
};
export type ThemeBook = { active: string; themes: PublicTheme[] };
export type ThemeCommand = 'open' | 'import' | 'save-file' | 'export' | 'delete';
export type ThemeOperation =
  | { type:'list' | 'open' | 'import' | 'save-file' }
  | { type:'export' | 'delete'; ids: string[] }
  | { type:'select'; id: string }
  | { type:'save'; theme: PublicTheme };
export type ThemeReply = { book?: ThemeBook; active?:string; message?: string; errors?: string[] };

export function blankTheme(): PublicTheme {
  return {
    id:'dark',name:'Oscuro',tags:'básico',wallpaper:'plain',image:'',fit:'cover',opacity:100,background:'#000000',
    font:'Segoe UI',color:'#ffffff',scale:7,bold:false,italic:false,lineHeight:130,spacing:0,
    horizontal:'center',vertical:'middle',top:7,right:6,bottom:7,left:6,
    stroke:'#151515',strokeWidth:0,glow:0,glowColor:'#fff2d9',
    shadow:false,shadowColor:'#000000',offsetX:1,offsetY:4,blur:10,fill:'solid',soften:0,
    box:{enabled:false,color:'#000000',opacity:60,margin:10,radius:5,type:'lines',texture:'solid'},
    border:{enabled:false,color:'#f6e5c7',opacity:90,margin:18,radius:7,type:'box',texture:'solid',width:3},
    uppercase:false,wrap:'preserve',reference:'bottom',details:'full',extra:'',
    refScale:44,refColor:'#dcdcdc',autoFit:true,ratio:'screen',transition:'none',duration:320
  };
}

export function initialThemes(active: Theme = 'dark'): ThemeBook {
  function preset(id:string, name:string, patch:Partial<PublicTheme>) {
    return { ...blankTheme(), id, name, ...patch };
  }
  return { active, themes: [
    blankTheme(),
    preset('dawn','Amanecer',{wallpaper:'dawn',background:'#442e32',font:'Georgia',color:'#fff4dc',tags:'montañas, cálido',shadow:true}),
    preset('light','Claro',{background:'#ffffff',color:'#000000',refColor:'#333333'}),
    preset('night-blue','Azul nocturno',{background:'#0b1834',tags:'básico, azul'}),
    preset('sierra','Cordillera',{wallpaper:'sierra',background:'#0d2738',tags:'montañas, azul',shadow:true}),
    preset('forest','Bosque',{wallpaper:'forest',background:'#08282c',font:'Cambria',tags:'verde, naturaleza'}),
    preset('gold','Luz dorada',{wallpaper:'gold',background:'#201509',font:'Georgia',fill:'metal',color:'#ffe4a0',tags:'dorado, cálido',shadow:true}),
    preset('aurora','Aurora',{wallpaper:'aurora',background:'#10132d',tags:'turquesa, cielo',shadow:true}),
    preset('paper','Pergamino',{wallpaper:'paper',background:'#ede0c6',font:'Georgia',color:'#392e22',refColor:'#5d452f',tags:'crema, claro'}),
    preset('velvet','Terciopelo',{wallpaper:'velvet',background:'#210c30',font:'Cambria',italic:true,tags:'violeta, magenta'})
  ] };
}
