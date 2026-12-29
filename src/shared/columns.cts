import type { Settings } from './contracts.cjs';
export type Widths = Pick<Settings,'sidebarWidth'|'previewWidth'|'themesWidth'>;
export type Column = keyof Widths;
export const minimum:Widths = {sidebarWidth:220,previewWidth:190,themesWidth:108};
const maximum:Widths = {sidebarWidth:600,previewWidth:2000,themesWidth:900};

// Leave space for reading, the three handles, the collapse tab and outer padding.
// A temporary window resize does not overwrite the operator's preferred widths.
export function columns(input:Widths, collapsed:boolean, windowWidth:number) {
  const keys = (Object.keys(minimum) as Column[]).filter(k=>!collapsed || k!=='sidebarWidth');
  const remaining = windowWidth - 306 - (collapsed?48:55);
  const minSum = keys.reduce((n,k)=>n+minimum[k],0);
  const extra = keys.reduce((n,k)=>n+input[k]-minimum[k],0);
  const fraction = Math.max(0,Math.min(1,(remaining-minSum)/Math.max(extra,1)));
  const widths:Widths = {sidebarWidth:input.sidebarWidth,previewWidth:input.previewWidth,themesWidth:input.themesWidth};
  for (const k of keys) widths[k]=minimum[k]+Math.floor((input[k]-minimum[k])*fraction);
  const free = Math.max(0,remaining-keys.reduce((n,k)=>n+widths[k],0));
  const max = (k:Column)=>Math.min(maximum[k],widths[k]+free);
  return {widths,max};
}
