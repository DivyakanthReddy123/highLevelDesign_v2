/** The progress window: where you stand, and export, import and reset of everything saved in this browser. */
import { statsModel } from '../model.js';
import { $, esc, SYMBOL } from './dom.js';

export function createProgress(ctx) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog progress';
  dialog.setAttribute('aria-labelledby', 'progress-title');
  document.body.append(dialog);
  let asking = false;

  function draw(message = '') {
    const s = statsModel(ctx);
    const weak = ctx.store.weakTagsSorted(6);
    const fact = (value, label) => `<li><b>${value}</b><span>${label}</span></li>`;
    const action = (id, title, text) =>
      `<button type="button" class="act" data-action="${id}"><b>${title}</b><span>${text}</span></button>`;
    dialog.innerHTML = `<div class="dlg-head"><h2 id="progress-title" tabindex="-1">Your progress</h2>
        <button type="button" class="ib" data-close aria-label="Close">${SYMBOL.close}</button></div>
      <ul class="facts">
        ${fact(`${s.reviewed} of ${s.total}`, 'cards reviewed')}${fact(`${s.accuracy}%`, 'recall')}${fact(s.streak, s.streak === 1 ? 'day in a row' : 'days in a row')}
        ${fact(s.due, 'due now')}${fact(s.weak, s.weak === 1 ? 'weak card' : 'weak cards')}${fact(`${s.designsDone} of ${s.designsTotal}`, 'designs done')}
      </ul>
      ${weak.length ? `<p class="soft"><b>Weak topics:</b> ${weak.map((w) => esc(w.tag)).join(', ')}</p>` : ''}
      <div class="acts-list">
        ${action('export', 'Export progress', 'Save your reviews, schedule and weak topics as a file.')}
        ${action('import', 'Import progress', 'Bring back an export. It replaces the progress in this browser.')}
        ${
          asking
            ? `<div class="act ask" role="alert"><b>Reset everything?</b><span>All reviews, scores and dates in this browser are cleared. This cannot be undone.</span>
                <div><button type="button" class="yes" data-action="reset-now">Yes, reset</button><button type="button" data-action="reset-cancel">Keep my progress</button></div></div>`
            : action('reset', 'Reset progress', 'Clear every review, score and date in this browser.')
        }
      </div>
      <p class="flash" role="status">${esc(message)}</p>
      <p class="soft">Your progress stays in this browser only. On a site with HTTPS the app also opens without a network after the first visit.</p>
      <input id="progress-import-file" type="file" accept="application/json" hidden>`;
  }

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
  });

  return {
    open() {
      asking = false;
      draw();
      dialog.showModal();
      $('h2', dialog).focus();
    },
    close: () => dialog.close(),
    /** Draws again after an action, with a line that says what happened. */
    say(message) {
      asking = false;
      draw(message);
      $('h2', dialog).focus();
    },
    askReset(on) {
      asking = on;
      draw();
      $(on ? '[data-action="reset-cancel"]' : '[data-action="reset"]', dialog).focus();
    },
    fileInput: () => $('#progress-import-file', dialog),
  };
}
