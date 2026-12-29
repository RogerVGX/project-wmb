import React, { useEffect, useRef, useState } from 'react';
import type { ImportProgress, ImportResult, SermonSummary } from '../shared/contracts.cjs';
import './import.css';

type Props = { onImported: (sermons: SermonSummary[]) => Promise<void> };

export function ImportControls({ onImported }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [language, setLanguage] = useState('es');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { if (editing) dialog.current?.showModal(); }, [editing]);
  useEffect(() => window.wmb.onImportCommand(command => {
    if (busy || editing) return;
    if (command === 'language') {
      setEditing(true);
    } else {
      void start(command === 'folder');
    }
  }), [language, busy, editing, onImported]);

  async function start(folder: boolean) {
    setBusy(true);
    setResult(null);
    setError('');
    const unsubscribe = window.wmb.onImportProgress(setProgress);
    try {
      let batch: ImportResult | null;
      if (folder) {
        batch = await window.wmb.importFolder(language);
      } else {
        const item = await window.wmb.importJson(language);
        batch = item && { imported: [item], failed: [] };
      }
      if (!batch) return;
      if (batch.imported.length) await onImported(batch.imported);
      setResult(batch);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      unsubscribe();
      setProgress(null);
      setBusy(false);
    }
  }

  return <>
    {editing && <dialog ref={dialog} className="display-dialog import-language" aria-labelledby="import-title" onClose={() => setEditing(false)}>
      <form method="dialog" onSubmit={event => {
        const code = new FormData(event.currentTarget).get('language');
        if (typeof code === 'string') setLanguage(code.toLowerCase());
      }}>
        <div className="dialog-bar"><h2 id="import-title">Idioma de importación</h2></div>
        <label>Código de idioma
          <input autoFocus name="language" defaultValue={language} required
            pattern="[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*" title="Por ejemplo, es, en o pt-BR" />
        </label>
        <p>Se usará para los archivos JSON sin idioma. Por ejemplo, es para español o en para inglés.</p>
        <div className="dialog-actions">
          <button type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button className="accept">Guardar</button>
        </div>
      </form>
    </dialog>}
    {(progress || result || error) && <div className="import-status" role="status">
      {!busy && <button aria-label="Cerrar informe de importación" onClick={() => { setResult(null); setError(''); }}>×</button>}
      {progress && <><span>{progress.completed} / {progress.total} · {progress.file || 'Preparando…'}</span>
        <progress aria-label="Progreso de importación" max={progress.total || 1} value={progress.completed} /></>}
      {result && (result.imported.length || result.failed.length ?
        <><span>Importados o actualizados · {result.imported.length}</span>
          {!!result.failed.length && <details><summary>Archivos con error · {result.failed.length}</summary>
            {result.failed.map(f => <p key={f.file}><strong>{f.file}</strong> · {f.error}</p>)}
          </details>}</> : 'No se encontraron archivos JSON.')}
      {error && <span role="alert">{error}</span>}
    </div>}
  </>;
}
