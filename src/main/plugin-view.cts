import type { HtmlOptions, Settings, Slide, ViewName } from '../shared/contracts.cjs';
import { colors, htmlWeight, views, routes } from '../shared/display.cjs';
import { sermonReference } from '../shared/reference.cjs';

export function publicState({ slide, settings }: { slide: Slide | null; settings: Settings }) {
  const [foreground, background] = colors[settings.theme];
  const html = Object.fromEntries(views.map(view => {
    const { image, ...options } = settings.html[view];
    return [view, { ...options, image: !!image, fontWeight: htmlWeight(settings, view),
      color: options.color ?? foreground, background: options.background ?? background }];
  })) as Record<ViewName, Omit<HtmlOptions, 'image'> & { image: boolean; fontWeight: number }>;
  // Older browser sources read the base weight directly from the SSE settings.
  return { slide, settings: { ...settings, fontWeight: settings.pluginFontWeight, html } };
}

// Serialized into the browser source. Keep this function independent of the Electron process.
function browserSource(view: ViewName, reference: typeof sermonReference) {
  type Frame = ReturnType<typeof publicState> & { revision: number };
  const root = document.documentElement;
  const stage = document.getElementById('stage')!;
  const content = document.getElementById('content')!;
  const text = document.getElementById('text')!;
  const title = document.getElementById('title')!;
  const custom = document.getElementById('custom') as HTMLLinkElement;
  let revision = -1;

  function fit() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height || !text.textContent) return;
    content.style.removeProperty('zoom');
    const range = document.createRange();
    range.selectNodeContents(text);
    const singleLine = ['pre', 'nowrap'].includes(getComputedStyle(text).whiteSpace);
    const fits = () => {
      const box = content.getBoundingClientRect();
      // A pre-wrapped line may have a hanging space after its last visible glyph.
      if (singleLine) {
        const ink = range.getBoundingClientRect();
        if (ink.left < box.left || ink.right > box.right) return false;
      }
      return box.height <= height &&
        content.scrollWidth <= content.clientWidth && text.scrollWidth <= text.clientWidth &&
        title.scrollWidth <= title.clientWidth;
    };
    const tryScale = (scale: number) => {
      root.style.setProperty('--fit-scale', String(scale));
      return fits();
    };
    if (tryScale(1)) return;
    let low = 0, high = 1;
    for (let i = 0; i < 14; i++) {
      const mid = (low + high) / 2;
      if (tryScale(mid)) low = mid;
      else high = mid;
    }
    // Fixed pixel sizes in custom styles may not respond to the font variable.
    if (!tryScale(low || 1)) {
      low = 0;
      high = 1;
      for (let i = 0; i < 16; i++) {
        const mid = (low + high) / 2;
        content.style.zoom = String(mid);
        if (fits()) low = mid;
        else high = mid;
      }
      content.style.zoom = String(low || high);
    }
  }

  function render({ slide, settings, revision: next }: Frame) {
    const opts = settings.html[view];
    const variables = {
      'font-weight': opts.fontWeight,
      'font': opts.font, 'line': opts.lineHeight / 100, 'align': opts.horizontal,
      'vertical': { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[opts.vertical],
      'wrap': opts.noWrap ? 'pre' : 'pre-wrap', 'color': opts.color,
      'background': opts.transparent ? 'transparent' : opts.background,
      'image': opts.image ? 'url("/image/' + view + '?v=' + next + '")' : 'none'
    };
    for (const [key, value] of Object.entries(variables)) root.style.setProperty('--' + key, String(value));
    document.body.className = slide ? settings.theme : 'empty';
    text.textContent = slide?.text ?? '';
    title.textContent = slide ? reference(slide.title, slide.sermonId) : '';
    if (opts.dataTag && slide) {
      Object.assign(content.dataset, { sermonId: slide.sermonId, language: slide.language,
        position: slide.position, part: slide.part ?? 0 });
    } else {
      for (const key of ['sermonId', 'language', 'position', 'part']) delete content.dataset[key];
    }
    if (revision !== next) {
      revision = next;
      custom.href = '/css/' + view + '?v=' + revision;
    }
    fit();
    void document.fonts.ready.then(fit);
  }
  let timer = 0;
  let pending: Frame;
  const stream = new EventSource('/events');
  stream.onmessage = event => {
    pending = JSON.parse(event.data);
    if (!pending.slide) {
      window.clearTimeout(timer);
      timer = 0;
      render(pending);
      return;
    }
    if (!timer) timer = window.setTimeout(() => { timer = 0; render(pending); }, pending.settings.pluginInterval);
  };
  new ResizeObserver(fit).observe(stage);
  addEventListener('resize', fit);
  custom.addEventListener('load', fit);
  document.fonts.addEventListener('loadingdone', fit);
}

export function viewPage(name: ViewName): string {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
@layer defaults {
  :root { --fit-scale:1; --font-weight:600; --line:1.3; }
  * { box-sizing:border-box }
  html,body { margin:0; width:100%; height:100%; overflow:auto }
  body { display:flex; justify-content:center; align-items:var(--vertical,center);
    padding:3vh 2.5vw; color:var(--color,white); background:var(--background,transparent) var(--image,none) center/cover no-repeat;
    font-family:var(--font,Arial),sans-serif; text-align:var(--align,center); }
  #stage { display:flex; flex-direction:column; justify-content:var(--vertical,center);
    width:100%; height:100%; min-width:0 }
  #content { flex:none; width:100%; padding:0.35vh 0.25vw; line-height:var(--line); overflow-wrap:anywhere }
  #text { font-size:calc(clamp(16px, min(4.2vw, 8vh), 160px) * var(--fit-scale));
    font-weight:var(--font-weight); white-space:var(--wrap,pre-wrap) }
  #title { font-size:calc(clamp(11px, 1.5vw, 52px) * var(--fit-scale)); margin-top:0.55em }
  #title:empty { display:none }
}
body.empty { visibility:hidden; background:transparent !important }
</style><link id="custom" rel="stylesheet" href="/css/${routes[name]}"></head>
<body class="empty"><div id="stage"><div id="content"><div id="text"></div><div id="title"></div></div></div>
<script>(${browserSource.toString()})(${JSON.stringify(name)}, ${sermonReference.toString()})</script></body></html>`;
}
