import type { Database } from './database.cjs';
import type { HtmlOptions, Settings } from '../shared/contracts.cjs';
import { defaultSettings, fonts, views } from '../shared/display.cjs';
export { defaultSettings, views };

// Store the explicit external monitor separately from renderer settings snapshots.
export function displayPreference(db: Database) {
 return {
   read(): number | null {
     const row = db.prepare("SELECT value FROM app_settings WHERE key='projection.display'").get();
     const value = row?.value;
     return typeof value === 'string' && /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value))
       ? Number(value) : null;
   },
   save(id: number) {
     db.prepare("INSERT INTO app_settings(key,value) VALUES('projection.display',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(id));
   }
 };
}

function validateHtml(options: HtmlOptions): HtmlOptions {
 const color = (value: unknown) => value === null || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value));
 if (!options || !color(options.color) || !color(options.background) || !fonts.includes(options.font)
     || !Number.isInteger(options.lineHeight) || options.lineHeight < 100 || options.lineHeight > 250
     || !['left', 'center', 'right'].includes(options.horizontal)
     || !['top', 'middle', 'bottom'].includes(options.vertical)
     || ![options.bold, options.transparent, options.noWrap, options.dataTag].every(x => typeof x === 'boolean')
     || !['jpeg', 'png', 'webp'].includes(options.format)
     || typeof options.image !== 'string' || options.image.length > 6000000
     || (options.image && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(options.image))) {
   throw new Error('Configuración HTML inválida');
 }
 const { color: foreground, background, font, lineHeight, bold, horizontal, vertical, transparent, noWrap, dataTag, image, format } = options;
 return { color: foreground, background, font, lineHeight, bold, horizontal, vertical, transparent, noWrap, dataTag, image, format };
}

export function validateSettings(value: unknown): Settings {
 if (!value || typeof value !== 'object') throw new Error('Configuración inválida');
 const s = value as Settings;
 const {uiMode='dark',previewWidth=322,themesWidth=158} = s;
 if (!['dark','light'].includes(uiMode) || !Number.isInteger(previewWidth) || previewWidth<190 || previewWidth>2000 ||
     !Number.isInteger(themesWidth) || themesWidth<108 || themesWidth>900) throw Error('Diseño de interfaz inválido');
 if (typeof s.showCredit !== 'boolean' || typeof s.pluginAutoStart !== 'boolean') throw new Error('Preferencias inválidas');
 if (![s.fontWeight, s.pluginFontWeight].every(weight => [400,500,600,700,800].includes(weight))) throw new Error('Peso de fuente inválido');
 if (!['dark', 'light', 'night-blue'].includes(s.theme) || !Number.isInteger(s.sidebarWidth) || s.sidebarWidth < 220 || s.sidebarWidth > 600 || typeof s.sidebarCollapsed !== 'boolean' || typeof s.splitEnabled !== 'boolean' || !Number.isInteger(s.splitLimit) || s.splitLimit < 40 || s.splitLimit > 5000 || typeof s.pluginHost !== 'string' || !s.pluginHost.trim() || s.pluginHost.length > 255 || !Number.isInteger(s.pluginPort) || s.pluginPort < 1 || s.pluginPort > 65535 || !Number.isInteger(s.pluginInterval) || s.pluginInterval < 50 || s.pluginInterval > 10000 || !s.viewCss || views.some(v => typeof s.viewCss[v] !== 'string' || s.viewCss[v].length > 100000)) throw new Error('Configuración inválida');
 const html = Object.fromEntries(views.map(view => [view, validateHtml(s.html?.[view])])) as Settings['html'];
 return { uiMode,previewWidth,themesWidth,showCredit: s.showCredit, pluginAutoStart: s.pluginAutoStart, html, theme: s.theme, fontWeight: s.fontWeight, pluginFontWeight: s.pluginFontWeight, sidebarWidth: s.sidebarWidth, sidebarCollapsed: s.sidebarCollapsed, splitEnabled: s.splitEnabled, splitLimit: s.splitLimit, pluginHost: s.pluginHost, pluginPort: s.pluginPort, pluginInterval: s.pluginInterval, viewCss: Object.fromEntries(views.map(v => [v, s.viewCss[v]])) as Settings['viewCss'] };
}
export function readSettings(db: Database): Settings {
 const row = db.prepare("SELECT value FROM app_settings WHERE key='settings'").get() as { value: string } | undefined;
 if (!row) return defaultSettings();
 try {
   const saved = JSON.parse(row.value);
   const defaults = defaultSettings();
   // Blank CSS used to mean "no customization". After migration, an empty editor is intentional.
   if (saved.presetVersion === undefined) {
     for (const view of views) {
       if (saved.viewCss?.[view]?.trim()) continue;
       if (saved.viewCss) saved.viewCss[view] = defaults.viewCss[view];
       if (saved.html?.[view] && view !== 'widescreen') {
         saved.html[view].color ??= defaults.html[view].color;
         saved.html[view].background ??= defaults.html[view].background;
       }
     }
   }
   // Adopt the old shared value once, before either output is edited.
   saved.pluginFontWeight ??= saved.fontWeight ?? defaults.pluginFontWeight;
   return validateSettings({ ...defaults, ...saved });
 } catch { return defaultSettings(); }
}
export function writeSettings(db: Database, value: unknown): Settings {
 const settings = validateSettings(value);
 db.prepare("INSERT INTO app_settings(key,value) VALUES('settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify({ ...settings, presetVersion: 1 }));
 return settings;
}
