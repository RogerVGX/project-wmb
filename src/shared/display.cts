import type { HtmlOptions, Settings, Theme, ViewName } from './contracts.cjs';

export const views: ViewName[] = ['widescreen', 'text', 'standard', 'text-aux-control'];
// Preserve the original SQLite keys and existing browser-source links.
export const labels: Record<ViewName, string> = {
  widescreen: 'HTML - Image', text: 'HTML 1', standard: 'HTML 2', 'text-aux-control': 'HTML 3'
};
export const routes: Record<ViewName, string> = {
  widescreen: 'widescreen', text: 'text', standard: 'text2', 'text-aux-control': 'text3'
};
export const presets: Record<ViewName, string> = {
  widescreen: `/* HTML - Image · 1920 × 1080
   Elige una imagen en Configuración de visualización. */
body {
  background: var(--background) var(--image) center / cover no-repeat;
  padding: 5vh 5vw;
}
#stage { width: 100%; height: 100%; }
#content { text-shadow: 0 2px 6px rgb(0 0 0 / 45%); }`,

  text: `/* HTML 1 · Lower third */
body {
  align-items: flex-end;
  background: linear-gradient(to top,
    rgb(0 0 0 / 96%), rgb(0 0 0 / 68%) 20%, transparent 38%),
    var(--image) center / cover no-repeat, var(--background);
  padding: 0 3vw 3vh;
}
#stage { width: 100%; height: 28vh; }
#content { text-shadow: 0 2px 5px black; }`,

  standard: `/* HTML 2 · Panel derecho */
body {
  padding: 0;
  justify-content: flex-end;
  background: transparent;
}
#stage {
  width: 23vw;
  height: 100vh;
  background: var(--image) center / cover no-repeat, var(--background);
}
#content { padding: 3vh 1.4vw; }
#text { font-size: calc(clamp(16px, 2vw, 58px) * var(--fit-scale)); }
#title { font-size: calc(clamp(11px, 1vw, 32px) * var(--fit-scale)); }`,

  'text-aux-control': `/* HTML 3 · 1920 × 1080
   60% de transparencia en el fondo, texto opaco. */
body {
  background: var(--image) center / cover no-repeat,
    color-mix(in srgb, var(--background) 40%, transparent);
  padding: 5vh 5vw;
}
#stage { width: 100%; height: 100%; }`
};
export const fonts = ['Arial', 'Segoe UI', 'Calibri', 'Verdana', 'Georgia', 'Tahoma', 'Times New Roman', 'Trebuchet MS'];
export const colors: Record<Theme, [string, string]> = {
  dark: ['#ffffff', '#000000'], light: ['#000000', '#ffffff'], 'night-blue': ['#ffffff', '#0b1834']
};

export function htmlDefaults(view: ViewName): HtmlOptions {
  return {
    color: view === 'widescreen' ? null : '#ffffff',
    background: view === 'widescreen' ? null : '#000000', font: 'Arial',
    lineHeight: 130, bold: false, horizontal: 'center', vertical: view === 'text' ? 'bottom' : 'middle',
    transparent: view === 'text', noWrap: false, dataTag: false, image: '', format: 'jpeg'
  };
}

export function htmlWeight(settings: Settings, view: ViewName) {
  return settings.html[view].bold ? Math.max(700, settings.pluginFontWeight) : settings.pluginFontWeight;
}

export function defaultSettings(): Settings {
  return {
    showCredit: true, pluginAutoStart: false,
    uiMode:'dark', previewWidth:322, themesWidth:158,
    theme: 'dark', fontWeight: 600, pluginFontWeight: 600, sidebarWidth: 310, sidebarCollapsed: false,
    splitEnabled: false, splitLimit: 350, pluginHost: '127.0.0.1', pluginPort: 8765, pluginInterval: 250,
    viewCss: { ...presets },
    html: Object.fromEntries(views.map(view => [view, htmlDefaults(view)])) as Settings['html']
  };
}
