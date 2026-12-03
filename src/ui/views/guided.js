import { esc, layout, refList, sessionBox, stripNumber, titleBlock } from '../components.js';
import { href } from '../../core/router.js';
import { splitSentences } from '../../lib/text.js';

function points(step) {
  const list = Array.isArray(step.points) && step.points.length ? step.points : splitSentences(step.body);
  if (list.length <= 1) return `<p class="guided-copy">${esc(list[0] ?? '')}</p>`;
  return `<div class="guided-arrows">${list.map((p) => `<p><span aria-hidden="true">→</span>${esc(p)}</p>`).join('')}</div>`;
}

export function guidedView(ctx, design) {
  const { index, route } = ctx;
  const steps = design.steps;
  const stepNo = Math.min(Math.max(1, route.step), steps.length);
  const step = steps[stepNo - 1];
  const isLast = stepNo === steps.length;
  const category = index.categoryById.get(design.category)?.title ?? design.category;
  const practice = index.practiceById.get(design.id);
  const next = index.guided[design.index + 1];

  const main = `${titleBlock({ item: design, kicker: category, counter: `Step ${stepNo} of ${steps.length}`, dash: { total: steps.length, current: stepNo, done: steps.map((_, i) => i < stepNo - 1) } })}
    ${stepNo === 1 && design.tags?.length ? `<div class="topic-row"><span>Topics</span>${design.tags.map((t) => `<span class="topic-chip">${esc(t)}</span>`).join('')}</div>` : ''}
    <section class="guided-step-readable" aria-labelledby="step-title">
      <div class="label" id="step-title">Step ${stepNo} · ${esc(stripNumber(step.name))}</div>
      <div class="guided-step-content">${points(step)}</div>
      ${step.diagram ? `<pre class="diagram" aria-label="Diagram">${esc(step.diagram)}</pre>` : ''}
    </section>
    ${isLast ? `<div class="hook summary-box"><b>60-second summary</b><p>${esc(design.summary)}</p></div>` : ''}
    <div class="actions">
      ${stepNo > 1 ? `<a class="ghost" href="${href('guided', design.id, stepNo - 1)}">← Back</a>` : ''}
      ${
        !isLast
          ? `<a class="primary" href="${href('guided', design.id, stepNo + 1)}">Next: ${esc(stripNumber(steps[stepNo].name))} →</a>`
          : `<button type="button" class="primary" data-action="finish-guided">Mark complete${practice ? ' & practice' : next ? ' & continue' : ''} →</button>`
      }
    </div>`;

  const concepts = (design.concepts ?? []).map((id) => index.cardById.get(id)).filter(Boolean);
  const right = `${practice ? `<h4>Practice</h4><ul class="link-list"><li><a href="${href('practice', design.id)}">→ Answer it yourself (${practice.stages.length} questions)</a></li></ul>` : ''}
    ${concepts.length ? `<h4>Concepts used</h4><ul class="link-list">${concepts.map((c) => `<li><a href="${href('learn', c.id)}">→ ${esc(c.title)}</a></li>`).join('')}</ul>` : ''}
    ${refList(index, design.refs)}
    ${sessionBox(ctx)}`;

  return layout(ctx, { current: design, main, right });
}
