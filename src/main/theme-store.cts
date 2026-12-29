import { randomUUID } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Database } from './database.cjs';
import type { Theme } from '../shared/contracts.cjs';
import { backdrops, blankTheme, initialThemes, textures, type PublicTheme, type ThemeBook } from '../shared/themes.cjs';

const choices: Record<string,readonly string[]> = {
  wallpaper:backdrops, fit:['cover','contain','stretch','tile'], fill:textures, texture:textures,
  horizontal:['left','center','right','justify'], vertical:['top','middle','bottom'], type:['lines','box'],
  wrap:['normal','preserve','single','balance'], reference:['bottom','top','hidden'], details:['title','number','full'],
  ratio:['screen','wide','standard'], transition:['none','fade','rise']
};
const maxThemes = 500, maxImageData = 96000000;
const ranges: Record<string,[number,number]> = {
  scale:[1,30], lineHeight:[100,250], spacing:[-3,30], opacity:[0,100], top:[0,35], bottom:[0,35],
  left:[0,35], right:[0,35], strokeWidth:[0,20], glow:[0,80], offsetX:[-60,60], offsetY:[-60,60],
  blur:[0,80], soften:[0,20], margin:[0,70], radius:[0,90], width:[1,24], refScale:[15,100], duration:[100,2000]
};
function valid(key:string, value:unknown, sample:unknown): boolean {
  if (typeof sample !== typeof value) return false;
  if (typeof value === 'boolean') return true;
  if (typeof value === 'number') {
    const [low,high] = ranges[key];
    return Number.isFinite(value) && value >= low && value <= high;
  }
  if (typeof value !== 'string') return false;
  if (choices[key]) return choices[key].includes(value);
  if (key === 'id') return /^[a-zA-Z0-9-]{1,64}$/.test(value);
  if (key === 'name') return !!value.trim() && value.length <= 80;
  if (key === 'tags' || key === 'extra') return value.length <= 240;
  if (key === 'font') return /^[\p{L}\p{N} ._-]{1,80}$/u.test(value);
  if (key === 'image') return !value || (value.length <= 6000000 &&
    /^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/]+=*$/.test(value));
  return /^#[0-9a-f]{6}$/i.test(value);
}

// Copy only known fields. No file paths, URLs, script or user CSS in presentation themes.
function fields(input: unknown, defaults: object): Record<string,unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Tema inválido');
  const result: Record<string,unknown> = {};
  for (const [key,sample] of Object.entries(defaults)) {
    const value = (input as Record<string,unknown>)[key];
    if (typeof sample === 'object') result[key] = fields(value,sample);
    else if (valid(key,value,sample)) result[key] = value;
    else throw Error('Campo de tema inválido · ' + key);
  }
  return result;
}
export function validateTheme(input: unknown): PublicTheme {
  const theme = fields(input,blankTheme()) as PublicTheme;
  theme.name = theme.name.trim();
  return theme;
}

export function themeFile(theme: PublicTheme) {
  return JSON.stringify({format:'project-wmb-theme',version:1,theme},null,2);
}
export function themeFilename(theme: PublicTheme) {
  const name = theme.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/,'');
  return 'WMB - '+(name || 'Tema')+'.wmb-theme.json';
}
export async function exportThemes(directory:string, themes:PublicTheme[]) {
  const errors:string[] = [];
  for (const theme of themes) {
    try {
      const name = themeFilename(theme);
      for (let n=1; ; n++) {
        const file = n === 1 ? name : name.replace('.wmb-theme.json',' ('+n+').wmb-theme.json');
        try {
          await writeFile(join(directory,file),themeFile(theme),{flag:'wx'});
          break;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || n > 999) throw error;
        }
      }
    } catch { errors.push(theme.name + ' · No se pudo exportar'); }
  }
  return {message:'Temas exportados · ' + (themes.length-errors.length), errors};
}

export class ThemeStore {
  book: ThemeBook;
  constructor(private db: Database, fallback: Theme) {
    const read = db.prepare('SELECT value FROM app_settings WHERE key=?');
    const raw = read.get('public-themes')?.value;
    this.book = initialThemes(fallback);
    if (typeof raw === 'string') {
      // A bad catalog entry must not strand the user at the splash screen.
      try {
        const items: unknown = JSON.parse(raw);
        if (Array.isArray(items)) {
          const valid = new Map<string,PublicTheme>();
          for (const item of items) {
            try {
              const theme = validateTheme(item);
              valid.set(theme.id,theme);
            } catch { console.warn('Se omitió un tema inválido del perfil.'); }
          }
          if (valid.size) this.book.themes = [...valid.values()];
        }
      } catch { console.warn('Catálogo de temas ilegible. Se utilizan los temas predeterminados.'); }
    }
    const id = read.get('public-active')?.value;
    this.book.active = this.book.themes.find(t=>t.id===id)?.id ??
      this.book.themes.find(t=>t.id===fallback)?.id ?? this.book.themes[0].id;
  }
  get current() { return this.book.themes.find(t=>t.id===this.book.active)!; }

  private commit(active:string, themes=this.book.themes) {
    if (!themes.some(t=>t.id===active)) throw Error('Tema no encontrado');
    const write = this.db.prepare('INSERT OR REPLACE INTO app_settings(key,value) VALUES (?,?)');
    this.db.exec('BEGIN');
    try {
      if (themes !== this.book.themes) {
        if (themes.reduce((n,t)=>n+t.image.length,0)>maxImageData || themes.length>maxThemes)
          throw Error('La colección supera el límite de 500 temas o 96 MB de imágenes.');
        write.run('public-themes',JSON.stringify(themes));
      }
      write.run('public-active',active);
      this.db.exec('COMMIT');
      this.book = {active,themes};
      return this.book;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  select(id:string) { return this.commit(id); }
  save(input:unknown) {
    const theme = validateTheme(input);
    const themes = [...this.book.themes];
    const index = themes.findIndex(t=>t.id===theme.id);
    if (index < 0) themes.push(theme);
    else themes[index] = theme;
    return this.commit(theme.id,themes);
  }
  selected(ids:string[]) {
    if (!Array.isArray(ids) || !ids.length) throw Error('Selecciona al menos un tema.');
    const themes = this.book.themes.filter(t=>ids.includes(t.id));
    if (themes.length !== ids.length) throw Error('Selección de temas inválida');
    return themes;
  }
  remove(ids:string[]) {
    this.selected(ids);
    const remaining = this.book.themes.filter(t=>!ids.includes(t.id));
    if (!remaining.length) throw Error('Conserva al menos un tema.');
    return this.commit(ids.includes(this.book.active) ? remaining[0].id : this.book.active,remaining);
  }
  async importFiles(files:string[],activate:boolean) {
    const themes = [...this.book.themes];
    let active = this.book.active;
    let imageBytes = themes.reduce((n,t)=>n+t.image.length,0);
    let repeated = 0;
    const errors:string[] = [];
    for (const path of files) {
      try {
        if ((await stat(path)).size > 6100000) throw Error('Archivo demasiado grande');
        const file = JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''));
        if (file.format!=='project-wmb-theme' || file.version!==1) throw Error('Formato no compatible');
        const item = validateTheme(file.theme);
        // An ID may refer to a local edit. Reuse a copy previously imported under a new ID.
        const conflict = themes.some(t=>t.id===item.id);
        const same = conflict && themes.find(t=>isDeepStrictEqual({...t,id:item.id},item));
        if (same) {
          repeated++;
          if (activate) active = same.id;
          continue;
        }
        if (themes.length>=maxThemes || imageBytes+item.image.length>maxImageData)
          throw Error('Límite de la colección alcanzado.');
        if (conflict) item.id = randomUUID();
        themes.push(item);
        imageBytes += item.image.length;
        if (activate) active = item.id;
      } catch(error) {
        errors.push(basename(path)+' · '+(error instanceof Error ? error.message : 'Archivo inválido'));
      }
    }
    const count = themes.length - this.book.themes.length;
    if (count) this.commit(active,themes);
    else if (active!==this.book.active) this.select(active);
    return {book:this.book,errors,message:activate && !errors.length ? 'Tema abierto · '+this.current.name :
      'Importados · '+count+'   Repetidos · '+repeated};
  }
}
