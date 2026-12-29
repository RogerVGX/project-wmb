import { useEffect, useState } from 'react';
import type { AvailableUpdate, UpdateProgress } from '../shared/contracts.cjs';
import './update-banner.css';

const dismissedTag = 'wmb.dismissedUpdateTag';

export function UpdateBanner() {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [progress, setProgress] = useState<UpdateProgress>({phase: 'manual'});
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const unsubscribe = window.wmb.onUpdateProgress(value => {
      setFailed(false);
      setProgress(value);
    });
    void window.wmb.checkForUpdates().then(release => {
      if (!active || !release) return;
      try {
        if (localStorage.getItem(dismissedTag) === release.tag_name) return;
      } catch { /* Storage can be unavailable in a restricted profile. */ }
      setUpdate(release);
    }).catch(() => {});
    return () => { active = false; unsubscribe(); };
  }, []);

  if (!update) return null;
  function dismiss(tag: string) {
    setUpdate(null);
    try { localStorage.setItem(dismissedTag, tag); }
    catch { /* Still dismiss for the current session. */ }
  }

  const busy = ['downloading', 'verifying', 'installing'].includes(progress.phase);
  const canDownload = ['available', 'cancelled', 'error'].includes(progress.phase);
  const invoke = (action: () => Promise<void>) => {
    setFailed(false);
    void action().catch(() => setFailed(true));
  };
  return <div className="update-banner" role="region" aria-label="Actualización de Project WMB">
    <strong>Nueva versión {update.tag_name}</strong>
    <div className="update-status" role="status">
      {progress.phase === 'downloading' && <>
        <progress aria-label="Descargando instalador" value={progress.received} max={progress.total}/>
        <span>{Math.floor(progress.received * 100 / progress.total)} %</span>
      </>}
      {progress.phase === 'verifying' && 'Verificando instalador…'}
      {progress.phase === 'cancelled' && 'Descarga cancelada'}
      {progress.phase === 'installing' && 'Preparando la instalación…'}
      {progress.phase === 'manual' && 'Descarga manual disponible'}
      {progress.phase === 'ready' && (progress.message ||
        (progress.verified ? 'SHA-256 verificado' : 'Descarga lista · Sin SHA-256 publicado'))}
      {progress.phase === 'error' && <span className="update-error">{progress.message}</span>}
      {failed && <span className="update-error">No se pudo completar la operación.</span>}
    </div>
    {canDownload && <button type="button" className="primary-action" onClick={() => invoke(window.wmb.downloadUpdate)}>
      {progress.phase === 'available' ? 'Descargar' : 'Reintentar'}
    </button>}
    {progress.phase === 'downloading' && <button type="button" onClick={() => invoke(window.wmb.cancelUpdate)}>Cancelar</button>}
    {progress.phase === 'ready' && <button type="button" className="primary-action" onClick={() => invoke(window.wmb.installUpdate)}>Instalar</button>}
    <a href={update.releaseUrl} target="_blank" rel="noopener noreferrer" title="Abrir la publicación en el navegador">
      Abrir en GitHub
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 12 12 4M4 4h8v8"/>
      </svg>
    </a>
    {!busy && <button type="button" className="dismiss-update" title="Ocultar esta versión" aria-label={`Ocultar la versión ${update.tag_name}`}
      onClick={() => dismiss(update.tag_name)}>×</button>}
  </div>;
}
