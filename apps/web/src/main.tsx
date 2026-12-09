import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import App from './App';
import { isNative } from './lib/platform';
import { startDocTitle } from './lib/docTitle';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

startDocTitle();

// Local-first backup of the practice log (decision 0006): idle until the learner signs in, then sends new sessions
// and restores them on a fresh device. Its own chunk, so the entry bundle doesn't grow.
void import('./state/sync').then((m) => m.startSync());

// App-shell service worker: production web only (dev uses HMR; native shells serve bundled files).
if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) {
  const warm = () => {
    const sw = navigator.serviceWorker.controller;
    if (!sw) return;
    const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /\.woff2?($|\?)/.test(u));
    sw.postMessage({ type: 'warm', urls });
    // the rest of the font subsets (~3 MB) only on connections that aren't metered / save-data
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!conn?.saveData && !/(^|-)2g$|^3g$/.test(conn?.effectiveType ?? '')) {
      const idle = (cb: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 5000 }) : setTimeout(cb, 2000));
      idle(() => sw.postMessage({ type: 'warm-all' }));
    }
  };
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
  // first install: the worker claims this page → hand it the fonts this visit already downloaded
  navigator.serviceWorker.addEventListener('controllerchange', warm, { once: true });
}
