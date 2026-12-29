import { basename } from 'node:path';

const prefixes = { SPN: 'es', SPA: 'es', ENG: 'en', POR: 'pt', FRN: 'fr', FRE: 'fr', GER: 'de', ITL: 'it' };
const code = /(?:^|[\s_])([a-z]{2,3})?(\d{2}-\d{4}[a-z]{0,2})(?=$|[\s_])/i;

export function identify(file, info, fallback) {
  const stem = basename(file).replace(/\.pdf$/i, '');
  const names = [info.Title, info.Subject, stem].filter(Boolean);
  const match = names.map(name => name.match(code)).find(Boolean);
  if (!match) throw new Error('Falta el código del sermón (ej. SPN49-1225).');
  const id = match[2].toUpperCase();
  const prefix = names.map(name => name.match(code)?.[1]).find(Boolean)?.toUpperCase();
  const language = (prefixes[prefix] ?? info.Language ?? fallback).toLowerCase();
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(language)) throw new Error('Idioma inválido.');
  const titulo = names.map(name => name.replace(code, ' ').replace(/\s+VGR$/i, '')
    .replace(/_/g,' ').replace(/\s+/g,' ').trim()).find(Boolean) || id;
  return { id, titulo, language };
}

function marginKey(line) {
  return line.edge + ':' + line.text.replace(/\d+/g, '#').replace(/\s+/g, '').toLowerCase();
}

function repeatedMargins(pages) {
  const counts = new Map();
  for (const lines of pages) {
    const keys = new Set(lines.filter(l => l.edge && !l.marker).map(marginKey));
    for (const key of keys) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count > 1).map(([key]) => key));
}

function joinLine(left, right) {
  if (!left) return right;
  if (/\u00ad$/u.test(left) || (/\p{Ll}[-‐]$/u.test(left) && /^\p{Ll}/u.test(right))) {
    return left.slice(0, -1) + right;
  }
  if (/[-‐—¿¡(“]$/u.test(left) || /^[,.;:!?…)]/.test(right)) return left + right;
  return left + ' ' + right;
}

const imprint = /^(?:nota sobre los derechos de autor|copyright(?: notice)?\b|©|todos los derechos reservados|all rights reserved|impreso en\b|printed in\b|www\.branham\.org)/i;
const anchor = /^(\d{1,4})(?:[.)])?(?:\s+|$)(.*)$/u;

export function extract(pages, anomalies) {
  const repeated = repeatedMargins(pages);
  const raised = pages.some(lines => lines.some(line => line.marker));
  const paragraphs = [];
  const parrafos = [];
  let current;
  function finish() {
    if (!current) return;
    const { paragraph_number, page } = current;
    const text = current.text.replace(/\u00ad/g, '').trim();
    if (!text) {
      anomalies.push({ type: 'empty', paragraph_number, page });
      return;
    }
    const strange = [...new Set(text.match(/[\uFFFD\p{Co}\p{Cc}\u200b]/gu))];
    if (strange.length) anomalies.push({ type: 'characters', paragraph_number, page, characters: strange });
    paragraphs.push({ position: parrafos.length, paragraph_number, page });
    parrafos.push(paragraph_number + ' ' + text);
  }
  function start(number, text, page) {
    finish();
    if (current && number !== current.paragraph_number + 1) {
      anomalies.push({ type: 'sequence', expected: current.paragraph_number + 1, found: number, page });
    }
    current = { paragraph_number: number, text, page };
  }
  documentLoop: for (const [index, lines] of pages.entries()) {
    const page = index + 1;
    if (!lines.length) anomalies.push({ type: 'page-without-text', page });
    if (current && lines.some(l => /^www\.branham\.org/i.test(l.text)) &&
        !lines.some(l => l.marker || anchor.test(l.text) && !l.edge && !raised)) break;
    for (const line of lines) {
      if (line.edge && !line.marker && (repeated.has(marginKey(line)) ||
          /^(?:(?:página|page)\s+)?\d+(?:\s*(?:\/|de|of)\s*\d+)?$/i.test(line.text))) continue;
      if (!current && line.ornament) {
        // En las ediciones VGR el símbolo inicial ocupa el lugar del 1.
        const first = lines.find(l => l.marker);
        if (first && /^2\s/.test(first.text)) {
          anomalies.push({ type: 'implicit-first', paragraph_number: 1, page });
          start(1, line.text.replace('\uf6e1', '').trim(), page);
        }
        continue;
      }
      const end = line.text.includes('\uf6e1');
      const text = line.text.replaceAll('\uf6e1', '').trim();
      if (current && imprint.test(text)) break documentLoop;
      const match = (!raised || line.marker || /^\d{1,4}$/.test(text)) && text.match(anchor);
      if (match) start(Number(match[1]), match[2], page);
      else if (current && text) current.text = joinLine(current.text, text);
      if (current && end) break documentLoop;
    }
  }
  finish();
  if (!parrafos.length) throw new Error('No se encontraron párrafos numerados con texto.');
  return { paragraphs, parrafos };
}
