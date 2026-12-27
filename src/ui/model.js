/**
 * Page models: what a page shows, without how it looks. Both designs draw from the same
 * model, so switching between them never loses a feature.
 * Pure: no DOM access, covered by tests/model.test.js.
 */
import { href } from '../core/router.js';
import { progressKey } from '../core/content.js';
import { previewRatings } from '../core/scheduler.js';
import { analyzeAnswer, keywordLabel, splitSentences } from '../lib/text.js';
import { formatDue } from '../lib/dates.js';
import { DIFFICULTY_LABELS } from '../config.js';
import { categoryLook, moduleLook } from './kit/icons.js';

export const stripNumber = (name) => String(name ?? '').replace(/^\s*\d+\.\s*/, '');
export const shortTitle = (title) => String(title ?? '').replace(/^Design (an? )?/i, '');

const MINUTES_PER_REVIEW = 0.7;

const difficultyOf = (item) => DIFFICULTY_LABELS[item.difficulty] ?? DIFFICULTY_LABELS.medium;
const isReviewed = (store, kind, id) => Boolean(store.progressFor(progressKey(kind, id)));
const refsOf = (index, refs) => index.sortedRefs(refs).map((ref) => index.formatRef(ref));

/** Where the learner stands: cards reviewed, recall, streak, reviews due, designs done. */
export function statsModel({ index, store }) {
  const metrics = store.metrics(index.cards.map((c) => progressKey('card', c.id)));
  const designsDone = index.guided.filter((g) => isReviewed(store, 'guided', g.id)).length;
  return { ...metrics, designsDone, designsTotal: index.guided.length };
}

export function moduleModel({ store }, module) {
  const cards = module.cards.map((c) => ({
    id: c.id,
    title: c.title,
    href: href('learn', c.id),
    reviewed: isReviewed(store, 'card', c.id),
  }));
  const done = cards.filter((c) => c.reviewed).length;
  return {
    id: module.id,
    index: module.index,
    n: module.index + 1,
    title: module.title,
    short: module.title.split(' & ')[0].replace(/ Core$/, ''),
    summary: module.summary ?? '',
    ...moduleLook(module.id),
    cards,
    done,
    total: cards.length,
    finished: done === cards.length,
    next: cards.find((c) => !c.reviewed) ?? cards[0],
  };
}

/** The card to go on with: the last one opened, or the next one after it that was never reviewed. */
export function nextCard({ index, store }) {
  const open = (c) => !isReviewed(store, 'card', c.id);
  const last = index.cardById.get(store.get().lastVisited.learn);
  if (!last) return index.cards.find(open) ?? index.cards[0];
  if (open(last)) return last;
  return index.cards.slice(last.globalIndex + 1).find(open) ?? index.cards.find(open) ?? last;
}

/** The guided design or practice set that was open last, so home can offer to go on with it. */
function openDesign({ index, store }) {
  const recent = store.get().lastVisited.recent;
  if (recent?.section !== 'guided' && recent?.section !== 'practice') return null;
  const guided = recent.section === 'guided';
  const item = (guided ? index.guidedById : index.practiceById).get(recent.id);
  if (!item) return null;
  const total = guided ? item.steps.length : item.stages.length;
  const step = Math.min(recent.step ?? 1, total);
  return {
    title: shortTitle(item.title),
    place: `${guided ? 'step' : 'question'} ${step} of ${total}`,
    href: href(recent.section, item.id, step),
  };
}

export function homePage(ctx) {
  const { index, store } = ctx;
  const stats = statsModel(ctx);
  const card = nextCard(ctx);
  return {
    view: 'home',
    title: 'Home',
    stats,
    modules: index.modules.map((m) => moduleModel(ctx, m)),
    current: card.moduleIndex,
    nextUp: { id: card.id, title: card.title, note: card.tldr ?? '', module: card.moduleTitle, href: href('learn', card.id) },
    fresh: stats.reviewed === 0,
    open: openDesign(ctx),
    review: stats.due ? { count: stats.due, minutes: Math.max(1, Math.round(stats.due * MINUTES_PER_REVIEW)), href: href('review') } : null,
    categories: index.categories
      .map((cat) => ({
        id: cat.id,
        title: cat.title,
        ...categoryLook(cat.id),
        designs: index.guided
          .filter((g) => g.category === cat.id)
          .map((g) => ({
            id: g.id,
            title: shortTitle(g.title),
            difficulty: difficultyOf(g),
            done: isReviewed(store, 'guided', g.id),
            href: href('guided', g.id),
          })),
      }))
      .filter((cat) => cat.designs.length),
  };
}

function quizModel(quiz, state) {
  if (!quiz) return null;
  const selected = state?.selected ?? null;
  const answered = selected !== null;
  return { ...quiz, selected, answered, open: answered || Boolean(state?.revealed), correct: answered && selected === quiz.answer };
}

/** `review` is { position, total, cards } while the learner works through the due cards. */
export function cardPage(ctx, card, review = null) {
  const { index, store, session } = ctx;
  const progress = store.progressFor(progressKey('card', card.id));
  const quiz = quizModel(card.quiz, session.quiz.get(card.id));
  // Answering records a provisional review. A rating then replaces it, so its intervals start from the state before.
  const base = quiz?.answered ? progress?.prevSched : progress;
  const linkTo = (c) => (c ? { title: c.title, href: href('learn', c.id) } : null);
  return {
    view: 'card',
    id: card.id,
    title: card.title,
    difficulty: difficultyOf(card),
    review,
    module: moduleModel(ctx, index.moduleById.get(card.moduleId)),
    n: card.indexInModule + 1,
    meaning: card.meaning,
    why: card.why,
    when: card.when,
    example: card.example,
    tradeoffs: card.tradeoffs,
    phrase: card.phrase ?? '',
    hook: card.hook ?? '',
    tldr: card.tldr ?? '',
    details: card.details ?? [],
    types: card.types ?? [],
    quiz,
    ratings: previewRatings(base ?? {}).map((r) => ({ ...r, chosen: Boolean(quiz?.answered) && progress?.lastRating === r.id })),
    schedule: progress?.nextReviewAt ? `Next review ${formatDue(progress.nextReviewAt)}` : 'Not reviewed yet',
    previous: review ? null : linkTo(index.cards[card.globalIndex - 1]),
    next: review ? null : linkTo(index.cards[card.globalIndex + 1]),
    applied: (index.appliedIn.get(card.id) ?? [])
      .map((id) => index.guidedById.get(id))
      .filter(Boolean)
      .map((g) => ({ title: shortTitle(g.title), href: href('guided', g.id) })),
    refs: refsOf(index, card.refs),
  };
}

export function caughtUpPage({ index, store }, reviewed) {
  const upcoming = index.cards
    .map((c) => store.progressFor(progressKey('card', c.id))?.nextReviewAt)
    .filter(Boolean)
    .sort()[0];
  return {
    view: 'caught-up',
    title: 'All caught up',
    reviewed,
    upcoming: upcoming ? new Date(upcoming) : null,
    href: href('learn', store.get().lastVisited.learn ?? index.cards[0].id),
  };
}

export function guidedPage(ctx, design, step) {
  const { index, store } = ctx;
  const names = design.steps.map((s) => stripNumber(s.name));
  const total = names.length;
  const n = Math.min(Math.max(1, step), total);
  const now = design.steps[n - 1];
  const category = index.categoryById.get(design.category);
  const practice = index.practiceById.get(design.id);
  const following = index.guided[design.index + 1];
  return {
    view: 'guided',
    id: design.id,
    title: shortTitle(design.title),
    difficulty: difficultyOf(design),
    category: { title: category?.title ?? design.category, ...categoryLook(design.category) },
    n,
    total,
    name: names[n - 1],
    points: now.points?.length ? now.points : splitSentences(now.body),
    diagram: now.diagram ?? '',
    steps: names.map((name, i) => ({ n: i + 1, name, href: href('guided', design.id, i + 1) })),
    previous: n > 1 ? { href: href('guided', design.id, n - 1) } : null,
    next: n < total ? { name: names[n], href: href('guided', design.id, n + 1) } : null,
    last: n === total,
    summary: design.summary,
    tags: n === 1 ? (design.tags ?? []) : [],
    done: isReviewed(store, 'guided', design.id),
    finish: practice ? 'Done, now practice it' : following ? 'Done, next design' : 'Done',
    practice: practice ? { href: href('practice', design.id), questions: practice.stages.length } : null,
    concepts: (design.concepts ?? [])
      .map((id) => index.cardById.get(id))
      .filter(Boolean)
      .map((c) => ({ title: c.title, href: href('learn', c.id) })),
    refs: refsOf(index, design.refs),
  };
}

export const draftKey = (id, n) => `${id}:${n}`;

export function practicePage(ctx, set, question) {
  const { index, store, session } = ctx;
  const total = set.stages.length;
  const n = Math.min(Math.max(1, question), total);
  const stage = set.stages[n - 1];
  const key = draftKey(set.id, n);
  const draft = session.drafts.get(key) ?? '';
  const feedback = session.feedback.get(key) ?? null;
  const { hits } = feedback ?? analyzeAnswer(draft, stage.keywords);
  const category = index.categoryById.get(set.category);
  return {
    view: 'practice',
    id: set.id,
    title: shortTitle(set.title),
    category: { title: category?.title ?? set.category, ...categoryLook(set.category) },
    n,
    total,
    question: stage.q,
    prompt: set.prompt,
    key,
    draft,
    checked: Boolean(feedback),
    points: stage.keywords.map((k) => ({ label: keywordLabel(k), hit: hits.includes(keywordLabel(k)) })),
    sample: stage.sample,
    last: n === total,
    summary: set.summary,
    questions: set.stages.map((s, i) => ({
      n: i + 1,
      text: s.q,
      checked: session.feedback.has(draftKey(set.id, i + 1)),
      href: href('practice', set.id, i + 1),
    })),
    previous: n > 1 ? { href: href('practice', set.id, n - 1) } : null,
    next: n < total ? { href: href('practice', set.id, n + 1) } : null,
    guided: { href: href('guided', set.guidedId) },
    weak: store.weakTagsSorted(6),
    refs: refsOf(index, set.refs),
  };
}

export const missingPage = () => ({ view: 'missing', title: 'Page not found' });

/** Text for the key points of an answer, e.g. "You covered 3 of 5 key points. Still missing: TTL, eviction." */
export function coverageLine(points) {
  const missing = points.filter((p) => !p.hit).map((p) => p.label);
  const covered = `You covered ${points.length - missing.length} of ${points.length} key points.`;
  return missing.length ? `${covered} Still missing: ${missing.join(', ')}.` : covered;
}
