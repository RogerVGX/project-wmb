import type { SearchOptions, SermonSummary } from './contracts.cjs';

export type CatalogHit = { sermon: SermonSummary; source: 'title' | 'code' };
export const initialSources = { catalog: true, content: false };
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (s: string) => s.match(/[\p{L}\p{N}]+/gu) ?? [];
const compact = (s: string) => s.replace(/[\s./\p{Pd}]/gu, '');

export function indexCatalog(sermons: SermonSummary[]) {
  return sermons.map(sermon => {
    const title = fold(sermon.title);
    const code = compact(fold(sermon.id));
    const date = /^(\d{2})(\d{2})(\d{2})([a-z]*)$/.exec(code);
    const codes = [code];
    if (date) {
      const [, year, month, day, suffix] = date;
      codes.push('19'+code, day+month+'19'+year+suffix);
    }
    return { sermon, title, tokens: new Set(words(title)), codes };
  });
}

export function searchCatalog(index: ReturnType<typeof indexCatalog>, query: string, options: SearchOptions): CatalogHit[] {
  const phrase = fold(query.trim());
  const terms = words(phrase);
  if (!terms.length) return [];
  const code = compact(phrase);
  const byCode: CatalogHit[] = [];
  const byTitle: CatalogHit[] = [];
  const literal = options.exact && options.whole
    ? new RegExp(String.raw`(?<![\p{L}\p{N}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`, 'u')
    : null;
  for (const { sermon, title, tokens, codes } of index) {
    if (code && codes.some(c => c === code || (/^\d/.test(code) && c.startsWith(code)) || (!options.whole && c.includes(code)))) {
      byCode.push({ sermon, source: 'code' });
      continue;
    }
    const matches = (word: string) => options.whole ? tokens.has(word) : title.includes(word);
    if (options.exact ? (literal ? literal.test(title) : title.includes(phrase))
        : options.match === 'all' ? terms.every(matches) : terms.some(matches)) {
      byTitle.push({ sermon, source: 'title' });
    }
  }
  return byCode.concat(byTitle);
}
