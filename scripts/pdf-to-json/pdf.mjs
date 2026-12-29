import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// Los números volados comparten renglón con texto cuya línea base está más abajo.
export function linesOf(items, width, height) {
  const fragments = items.filter(item => item.str?.trim()).map(item => ({
    text: item.str, x: item.transform[4], y: item.transform[5],
    end: item.transform[4] + item.width, size: item.height
  })).sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const part of fragments) {
    const row = rows.at(-1);
    const tolerance = part.text.trim() === '\uf6e1' ? 0.6 : 0.36;
    if (row && row.y - part.y <= Math.max(part.size, row.size) * tolerance) {
      row.parts.push(part);
    } else {
      rows.push({ y: part.y, size: part.size, parts: [part] });
    }
  }
  return rows.map(({ y, parts }) => {
    parts.sort((a,b) => a.x - b.x);
    let text = '';
    for (const [index, part] of parts.entries()) {
      const prev = parts[index - 1];
      if (prev && part.x - prev.end > 0.14 * part.size) text += ' ';
      text += part.text;
    }
    const first = parts[0];
    const marker = /^\d{1,4}$/.test(first.text.trim()) && first.x < width * 0.25 &&
      parts.length > 1 && first.size < parts[1].size * 0.9 && first.y > parts[1].y;
    return { text: text.normalize('NFC').replace(/\s+/gu, ' ').trim(),
      edge: y > height * 0.9 ? 'top' : y < height * 0.09 ? 'bottom' : '',
      marker, ornament: first.text.trim() === '\uf6e1' && first.x < width / 2 };
  });
}

export async function readPdf(file) {
  const task = getDocument({ data: new Uint8Array(await readFile(file)), verbosity: 0 });
  try {
    const doc = await task.promise;
    const { info } = await doc.getMetadata();
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      const [x, y, right, top] = page.view;
      pages.push(linesOf(items, right - x, top - y));
      page.cleanup();
    }
    if (!pages.some(lines => lines.length)) throw new Error('PDF sin texto extraíble. Requiere OCR.');
    return { info, pages };
  } finally {
    await task.destroy();
  }
}
