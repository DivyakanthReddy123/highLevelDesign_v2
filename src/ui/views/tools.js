import { esc } from '../components.js';
import { progressKey } from '../../core/content.js';

export function toolsDialog({ session, store, index }) {
  if (!session.toolsOpen) return '';
  const m = store.metrics(index.cards.map((c) => progressKey('card', c.id)));
  return `<div class="tools-panel" data-action="close-tools-backdrop">
    <div class="tools-card" role="dialog" aria-modal="true" aria-labelledby="tools-title">
      <div class="tools-head">
        <div><b id="tools-title">Progress tools</b><span>Your progress is stored only in this browser. Export it to move devices or keep a backup.</span></div>
        <button type="button" class="icon-btn" data-action="toggle-tools" aria-label="Close">×</button>
      </div>
      <div class="tools-grid">
        <button type="button" class="tool-action" data-action="export"><b>Export progress</b><span>Download reviews, schedule and weak tags as JSON.</span></button>
        <button type="button" class="tool-action" data-action="import"><b>Import progress</b><span>Restore a previous export. This replaces the progress in this browser.</span></button>
        <button type="button" class="tool-action" data-action="reset"><b>Reset progress</b><span>Clear every review, score and schedule in this browser.</span></button>
      </div>
      ${session.flash ? `<div class="offline-note" role="status"><b>${esc(session.flash)}</b></div>` : ''}
      <div class="offline-note"><b>Offline</b><span>When served over HTTPS (for example GitHub Pages), the app and all content are cached after the first visit and open without a network.</span></div>
      <div class="mini metrics-strip"><span>${m.reviewed}/${m.total} cards reviewed</span><span>${m.accuracy}% recall</span><span>${m.weak} weak</span><span>${m.due} due</span></div>
      <input id="progress-import-file" type="file" accept="application/json" hidden>
    </div>
  </div>`;
}
