import { esc, shortTitle } from '../components.js';
import { href } from '../../core/router.js';
import { progressKey } from '../../core/content.js';

const pad2 = (n) => String(n).padStart(2, '0');

function progressLine(fraction) {
  const lit = Math.round(fraction * 24);
  return `<div class="progress-line" aria-hidden="true">${Array.from({ length: 24 }, (_, i) => `<i class="${i < lit ? 'hot' : ''}"></i>`).join('')}</div>`;
}

function continueCard({ index, store }) {
  const recent = store.get().lastVisited.recent;
  const card = recent?.section === 'learn' ? index.cardById.get(recent.id) : null;
  const design =
    recent && recent.section !== 'learn' ? (recent.section === 'guided' ? index.guidedById : index.practiceById).get(recent.id) : null;
  if (card) {
    return `<a class="continue-card" href="${href('learn', card.id)}">
      <div><div class="eyebrow">Continue where you left off</div><h2>${esc(card.title)}</h2>
      <p>Card ${card.globalIndex + 1} of ${index.cards.length} · ${esc(card.moduleTitle)}</p>${progressLine((card.globalIndex + 1) / index.cards.length)}</div>
      <div class="arrow" aria-hidden="true">→</div></a>`;
  }
  if (design) {
    const total = recent.section === 'guided' ? design.steps.length : design.stages.length;
    const step = Math.min(recent.step ?? 1, total);
    const unit = recent.section === 'guided' ? 'Step' : 'Question';
    return `<a class="continue-card" href="${href(recent.section, design.id, step)}">
      <div><div class="eyebrow">Continue ${recent.section === 'guided' ? 'guided design' : 'practice'}</div><h2>${esc(design.title)}</h2>
      <p>${unit} ${step} of ${total}</p>${progressLine(step / total)}</div>
      <div class="arrow" aria-hidden="true">→</div></a>`;
  }
  const first = index.cards[0];
  return `<a class="continue-card" href="${href('learn', first.id)}">
    <div><div class="eyebrow">Start here</div><h2>${esc(index.modules[0].title)}: ${esc(first.title)}</h2>
    <p>Module 1 of ${index.modules.length} · ${index.modules[0].cards.length} cards · then follow the path in order</p></div>
    <div class="arrow" aria-hidden="true">→</div></a>`;
}

function moduleCard(module, i, store) {
  const reviewed = module.cards.filter((c) => store.progressFor(progressKey('card', c.id))).length;
  const accent = ['', '', '', 'orange', 'amber', 'purple'][i % 6];
  return `<a class="topic-card learning-topic-card theme-${i % 6}" href="${href('learn', module.cards[0].id)}">
    <div class="card-top"><span class="pill">Module ${pad2(i + 1)}</span><span class="dot ${accent}"></span></div>
    <div>
      <div class="topic-meta">${module.cards.length} cards · ${reviewed} reviewed</div>
      <h3>${esc(module.title)}</h3>
      <p>${esc(module.summary ?? '')}</p>
      <div class="mini-arrow" aria-hidden="true">→</div>
    </div>
    <div class="topic-tooltip"><b>${esc(module.title)}</b><ul>${module.cards.map((c, ci) => `<li><span>${pad2(ci + 1)}</span>${esc(c.title)}</li>`).join('')}</ul></div>
  </a>`;
}

function designDirectory({ index, store }) {
  return index.categories
    .map((cat) => {
      const designs = index.guided.filter((g) => g.category === cat.id);
      if (!designs.length) return '';
      return `<div class="design-dir-group"><div class="label">${esc(cat.title)}</div><div class="design-dir-links">${designs
        .map((g) => {
          const done = store.progressFor(progressKey('guided', g.id));
          return `<a class="design-chip${done ? ' done' : ''}" href="${href('guided', g.id)}">${esc(shortTitle(g.title))}${done ? ' <b class="check" aria-label="done">✓</b>' : ''}</a>`;
        })
        .join('')}</div></div>`;
    })
    .join('');
}

export function homeView(ctx) {
  const { index, store } = ctx;
  const m = store.metrics(index.cards.map((c) => progressKey('card', c.id)));
  const guidedDone = index.guided.filter((g) => store.progressFor(progressKey('guided', g.id))).length;
  const review = m.due
    ? `<a class="review-strip" href="${href('review')}"><b>${m.due} card${m.due === 1 ? '' : 's'} due for review</b><span>Spaced repetition keeps what you learned. Start review →</span></a>`
    : '';
  return `<main id="main">
    <section class="hero">
      <div><div class="eyebrow">System design · interview track</div><h1 tabindex="-1">Think in <em>systems.</em></h1>
        <p>${index.cards.length} concept cards, ${index.guided.length} guided designs and ${index.practice.length} practice sets, distilled from <i>Designing Data-Intensive Applications</i>, Alex Xu's <i>System Design Interview</i> (Vols. 1–2) and <i>Acing the System Design Interview</i>.</p></div>
      <div class="stats">
        <div class="stat"><strong>${m.reviewed}</strong><span>Cards reviewed</span></div>
        <div class="stat"><strong>${guidedDone}</strong><span>Designs done</span></div>
        <div class="stat"><strong>${m.streak}</strong><span>Day streak</span></div>
      </div>
    </section>
    ${continueCard(ctx)}
    ${review}
    <section class="topic-section" aria-labelledby="modules-head"><div class="section-head" id="modules-head">Learning path <span>${index.modules.length} modules · ${index.cards.length} cards · in recommended order</span></div>
      <div class="topic-grid">${index.modules.map((mod, i) => moduleCard(mod, i, store)).join('')}</div></section>
    <section class="topic-section" aria-labelledby="designs-head"><div class="section-head" id="designs-head">Guided designs <span>${index.guided.length} interview problems · each has a practice set</span></div>
      <div class="design-dir">${designDirectory(ctx)}</div></section>
  </main>`;
}
