import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { convert } from '../scripts/pdf-to-json/index.mjs';
import { extract, identify } from '../scripts/pdf-to-json/sermon.mjs';
import { linesOf } from '../scripts/pdf-to-json/pdf.mjs';

// Minimal, searchable PDF with known text. No private files needed in CI.
function samplePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [4 0 R 6 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  for (const [i, lines] of [['1 Una pala-', 'bra entre dos'], ['paginas.', '2 Ultima linea.', 'Copyright notice']].entries()) {
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (5 + i*2) + ' 0 R >>');
    const stream = 'BT /F1 12 Tf 50 775 Td (Header) Tj 0 -100 Td ' +
      lines.map(line => '(' + line + ') Tj 0 -18 Td').join(' ') +
      ' 1 0 0 1 250 20 Tm (' + (i+1) + ') Tj ET\n';
    objects.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
  }
  let pdf = '%PDF-1.4\n';
  let table = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  objects.forEach((object, i) => {
    table += String(pdf.length).padStart(10, '0') + ' 00000 n \n';
    pdf += (i+1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  return pdf + table + 'trailer\n<< /Size ' + (objects.length+1) + ' /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF';
}

test('PDF batch isolates broken files and preserves exact fixture shape and page continuity', async t => {
  const input = await mkdtemp(join(tmpdir(), 'wmb-pdf-'));
  t.after(() => rm(input, { recursive: true, force: true }));
  const output = join(input, 'sermons');
  const report = join(input, 'report.json');
  await writeFile(join(input, '0-bad.pdf'), 'not a PDF');
  await writeFile(join(input, 'SPN49-1225 Ejemplo VGR.PDF'), samplePdf());
  const run = await convert({ input, output, report, language: 'en' });
  assert.deepEqual(JSON.parse(await readFile(report, 'utf8')), run);
  assert.equal(run.failed, 1);
  assert.equal(run.converted, 1);
  const ok = run.files.find(file => file.status === 'converted');
  assert.deepEqual(ok.paragraphs.map(p => [p.paragraph_number, p.page]), [[1,1],[2,2]]);
  assert.equal(ok.output, '49-1225.es.json');
  assert.deepEqual(JSON.parse(await readFile(join(output, ok.output), 'utf8')), {
    id:'49-1225', titulo:'Ejemplo', parrafos:['1 Una palabra entre dos paginas.', '2 Ultima linea.']
  });
});

test('raised paragraph anchors, opening ornament, sequence gaps, empty paragraphs and odd glyphs', () => {
  const item = (str, x, y, height = 10) => ({ str, transform:[0,0,0,0,x,y], width:12, height });
  const lines = linesOf([
    item('',45,490), item('Inicio.',67,495), item('2',45,470,7), item('Otro',63,468),
    item('5',45,440,7), item(' ',63,438), item('6',45,420,7), item('Fin� ',63,418),
    item('Nota Sobre Los Derechos de Autor',50,380)
  ], 391, 603);
  const anomalies = [];
  const result = extract([lines], anomalies);
  assert.deepEqual(result.parrafos, ['1 Inicio.', '2 Otro', '6 Fin�']);
  assert.deepEqual(anomalies.map(a => a.type), ['implicit-first','sequence','empty','characters']);
  assert.equal(anomalies[1].found, 5);
  assert.deepEqual(identify('ENG51-0503 Text.pdf', {Title:'ENG51-0503 English Title VGR'}, 'es'),
    {id:'51-0503', titulo:'English Title', language:'en'});
});
