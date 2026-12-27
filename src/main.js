/** Browser entry point: build the content index, open the store, start the app. */
import * as content from '../content/index.js';
import { buildContentIndex } from './core/content.js';
import { createStore } from './core/store.js';
import { createApp } from './ui/app.js';
import { APP } from './config.js';

function safeLocalStorage() {
  try {
    const probe = '__hld_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null; // private mode or blocked storage: progress lives in memory for this visit
  }
}

const index = buildContentIndex(content);
const store = createStore({ storage: safeLocalStorage(), key: APP.storageKey });
createApp({ root: document.getElementById('app'), index, store, app: APP }).start();

if ('serviceWorker' in navigator) {
  const worker = navigator.serviceWorker;
  if (location.protocol === 'https:') {
    // Production (e.g. GitHub Pages): cache the app for offline use. The worker starts after this page
    // has loaded, so once it takes over it gets the list of files that are already here.
    worker.addEventListener('controllerchange', () => {
      worker.controller?.postMessage({ keep: performance.getEntriesByType('resource').map((entry) => entry.name) });
    });
    window.addEventListener('load', () => worker.register('./service-worker.js').catch(() => {}));
  } else {
    // Local development over http: never serve modules cached by an earlier run.
    worker
      .getRegistrations()
      .then((registrations) => registrations.forEach((r) => r.unregister()))
      .catch(() => {});
  }
}
