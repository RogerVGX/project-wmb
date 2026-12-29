import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import type { ImportProgress, ImportResult } from '../shared/contracts.cjs';
import { importJson, type Database } from './database.cjs';

export function importLanguage(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value.trim())) {
    throw new Error('Código de idioma inválido.');
  }
  return value.trim().toLowerCase();
}

export async function importFolder(
  db: Database, directory: string, language: string, progress: (value: ImportProgress) => void
): Promise<ImportResult> {
  const fallback = importLanguage(language);
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && /\.json$/i.test(entry.name))
    .map(entry => entry.name).sort();
  const result: ImportResult = { imported: [], failed: [] };
  const total = files.length;
  progress({ total, completed: 0, file: '' });
  for (const [index, file] of files.entries()) {
    // El formato del conversor conserva el idioma fuera del JSON legado.
    const suffix = file.match(/\.([a-z]{2,3}(?:-[a-z0-9]{2,8})*)\.json$/i);
    try {
      result.imported.push(importJson(db, join(directory, file), suffix?.[1].toLowerCase() ?? fallback));
    } catch (error) {
      result.failed.push({ file, error: error instanceof Error ? error.message : String(error) });
    }
    progress({ total, completed: index + 1, file });
    // Ceder el bucle entre transacciones permite atender IPC y la proyección.
    await setImmediate();
  }
  return result;
}
