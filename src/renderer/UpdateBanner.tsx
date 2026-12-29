import { useEffect, useState } from 'react';
import type { AvailableUpdate } from '../shared/contracts.cjs';
import './update-banner.css';

const dismissedTag = 'wmb.dismissedUpdateTag';

export function UpdateBanner() {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  useEffect(() => {
    let active = true;
    void window.wmb.checkForUpdates().then(release => {
      if (!active || !release) return;
      try {
        if (localStorage.getItem(dismissedTag) === release.tag_name) return;
      } catch { /* Storage can be unavailable in a restricted profile. */ }
      setUpdate(release);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  if (!update) return null;
  function dismiss(tag: string) {
    setUpdate(null);
    try { localStorage.setItem(dismissedTag, tag); }
    catch { /* Still dismiss for the current session. */ }
  }

  const label = `Abrir ${update.tag_name} en GitHub con el navegador externo`;
  return <div className="update-banner" role="status">
    <a href={update.releaseUrl} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}>
      <span>Nueva versión {update.tag_name}</span>
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 12 12 4M4 4h8v8"/>
      </svg>
    </a>
    <button type="button" title="Ocultar esta versión" aria-label={`Ocultar la versión ${update.tag_name}`}
      onClick={() => dismiss(update.tag_name)}>×</button>
  </div>;
}
