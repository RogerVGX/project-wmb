import { mkdir, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readPdf } from './pdf.mjs';
import { extract, identify } from './sermon.mjs';

async function save(path, data) {
  await writeFile(path + '.tmp', JSON.stringify(data, null, 2) + '\n', 'utf8');
  await rename(path + '.tmp', path);
}

export async function convert({ input, output, report, language }) {
  const files = (await stat(input)).isDirectory()
    ? (await readdir(input, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /\.pdf$/i.test(entry.name))
      .map(entry => join(input, entry.name)).sort()
    : [input];
  if (!/\.json$/i.test(report) || resolve(dirname(report)) === resolve(output)) {
    throw new Error('Guarda el informe .json fuera de la carpeta de sermones.');
  }
  await mkdir(output, { recursive: true });
  await mkdir(dirname(report), { recursive: true });
  const summary = { total: files.length, converted: 0, failed: 0, files: [] };
  const seen = new Set();
  await save(report, summary);
  for (const file of files) {
    const entry = { file: basename(file), anomalies: [] };
    try {
      const { info, pages } = await readPdf(file);
      const metadata = identify(file, info, language);
      Object.assign(entry, metadata, { pages: pages.length });
      const { id, titulo } = metadata;
      const name = id + '.' + metadata.language + '.json';
      if (seen.has(name)) throw new Error('Código e idioma duplicados en el lote: ' + name);
      const { paragraphs, parrafos } = extract(pages, entry.anomalies);
      await save(join(output, name), { id, titulo, parrafos });
      seen.add(name);
      Object.assign(entry, { status: 'converted', output: name, count: parrafos.length, paragraphs });
      summary.converted++;
    } catch (error) {
      entry.status = 'failed';
      entry.error = error.message;
      summary.failed++;
    }
    summary.files.push(entry);
    await save(report, summary);
    console.log('[' + summary.files.length + '/' + summary.total + ']', entry.file,
      entry.error ?? (entry.output + ' · ' + entry.count + ' párrafos · ' + entry.anomalies.length + ' avisos'));
  }
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    input: { type: 'string', default: 'data/pdfs' },
    output: { type: 'string', default: 'data/sermons' },
    report: { type: 'string', default: 'data/import-report.json' },
    language: { type: 'string', default: 'es' }
  } });
  try {
    const summary = await convert(values);
    console.log(summary.converted, 'convertidos,', summary.failed, 'fallidos ·', values.report);
    if (summary.failed) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
