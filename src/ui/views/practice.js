import { esc, layout, refList, sessionBox, titleBlock } from '../components.js';
import { href } from '../../core/router.js';
import { analyzeAnswer } from '../../lib/text.js';

export function practiceView(ctx, set) {
  const { index, route, session, store } = ctx;
  const stages = set.stages;
  const qNo = Math.min(Math.max(1, route.step), stages.length);
  const stage = stages[qNo - 1];
  const isLast = qNo === stages.length;
  const draftKey = `${set.id}:${qNo}`;
  const draft = session.drafts.get(draftKey) ?? '';
  const feedback = session.feedback.get(draftKey);
  const live = analyzeAnswer(draft, stage.keywords);
  const coverage = Math.round((feedback?.coverage ?? live.coverage) * 100);
  const category = index.categoryById.get(set.category)?.title ?? set.category;

  const reveal = feedback
    ? `<div class="answer-box"><b>Model answer</b><br>${esc(stage.sample)}</div>
      <div class="keyword-grid">
        <div><div class="label" style="margin-top:18px">You covered</div>${feedback.hits.length ? feedback.hits.map((k) => `<span class="keyword hit">${esc(k)}</span>`).join('') : '<p class="copy">None of the expected points yet.</p>'}</div>
        <div><div class="label" style="margin-top:18px">Missing</div>${feedback.missing.length ? feedback.missing.map((k) => `<span class="keyword miss">${esc(k)}</span>`).join('') : '<p class="copy">Nothing major missing.</p>'}</div>
      </div>
      <div class="score-strip" aria-hidden="true"><i style="width:${Math.max(4, coverage)}%"></i></div>
      ${isLast ? `<div class="answer-box"><b>Full 60-second answer</b><br>${esc(set.summary)}</div>` : ''}`
    : '';

  const primary = feedback
    ? !isLast
      ? `<a class="primary" href="${href('practice', set.id, qNo + 1)}">Next question →</a>`
      : `<a class="primary" href="${href('guided', set.guidedId)}">Compare with the guided solution →</a>`
    : `<button type="button" class="primary" data-action="reveal-practice">Check my answer</button>`;

  const main = `${titleBlock({ item: set, kicker: `Practice · ${category}`, counter: `Question ${qNo} of ${stages.length}`, dash: { total: stages.length, current: qNo, done: stages.map((_, i) => i < qNo - 1) } })}
    <p class="copy prompt">${esc(set.prompt)}</p>
    <section class="practice-coach">
      <div><b>How this works:</b> write the answer you would say out loud, then check it. Coverage counts the key points a strong answer names; it is a prompt to reflect, not a grade.</div>
      <div class="coach-stat"><span data-live="coverage">${coverage}%</span> key points covered</div>
    </section>
    <section class="recall" aria-labelledby="practice-q">
      <h4>Question ${qNo} of ${stages.length}</h4>
      <div class="question" id="practice-q">${esc(stage.q)}</div>
      <label class="sr-only" for="practice-answer">Your answer</label>
      <textarea id="practice-answer" class="textarea" data-input="draft" data-key="${esc(draftKey)}" placeholder="Write your interview answer…">${esc(draft)}</textarea>
      ${feedback ? '' : `<p class="hint">Expected points: ${stage.keywords.length}. Tip: name the component, the reason, and the tradeoff.</p>`}
      ${reveal}
      <div class="actions">
        ${qNo > 1 ? `<a class="ghost" href="${href('practice', set.id, qNo - 1)}">← Back</a>` : ''}
        ${primary}
      </div>
    </section>`;

  const weak = store.weakTagsSorted(6);
  const right = `<h4>Guided solution</h4><ul class="link-list"><li><a href="${href('guided', set.guidedId)}">→ Step-by-step walkthrough</a></li></ul>
    <h4>Weak tags</h4><ul>${weak.length ? weak.map((w) => `<li>${esc(w.tag)} <span class="muted-count">${w.count}</span></li>`).join('') : '<li>None yet</li>'}</ul>
    ${refList(index, set.refs)}
    ${sessionBox(ctx)}`;

  return layout(ctx, { current: set, main, right });
}
