/**
 * Content validator. Enforces the schema and the editorial rules in docs/CONTENT_GUIDE.md.
 *
 * - errors   break the app or mislead learners (duplicate ids, bad quiz answers, dangling links,
 *            references to chapters that do not exist). CI always fails on errors.
 * - warnings are quality gaps (thin cards, legacy free-text refs, filler phrasing).
 *            `--strict` promotes warnings to errors; the finished curriculum must pass strict.
 */

import { analyzeAnswer } from '../../src/lib/text.js';

export const DIFFICULTIES = ['easy', 'medium', 'hard'];
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Phrases that signal padded, generic writing. Each card should say something specific instead. */
export const FILLER_PATTERNS = [
  /\bdelve\b/i,
  /\bit(?:'|’)?s (?:important|worth) (?:to )?not(?:e|ing)\b/i,
  /\bit is (?:important|worth) (?:to )?not(?:e|ing)\b/i,
  /\bplays? a (?:crucial|key|vital|pivotal) role\b/i,
  /\bin today(?:'|’)s\b/i,
  /\bseamless(?:ly)?\b/i,
  /\bcutting[- ]edge\b/i,
  /\bgame[- ]changer\b/i,
  /\ba myriad of\b/i,
  /\bnavigat(?:e|ing) the complexit/i,
  /\btapestry\b/i,
  /\bin the realm of\b/i,
  /\bunlock(?:s|ing)? the (?:power|potential)\b/i,
  /\bembark\b/i,
  /\bat the end of the day\b/i,
  /\bmagic(?:al)? bullet\b/i,
  /\brobust and scalable\b/i,
];

const CARD_TEXT_FIELDS = ['title', 'meaning', 'why', 'when', 'example', 'tradeoffs', 'phrase', 'hook', 'tldr'];

function makeReporter() {
  const errors = [];
  const warnings = [];
  return {
    errors,
    warnings,
    error: (where, msg) => errors.push(`${where}: ${msg}`),
    warn: (where, msg) => warnings.push(`${where}: ${msg}`),
  };
}

const isText = (v) => typeof v === 'string' && v.trim().length > 0;

function checkFiller(r, where, text) {
  for (const pattern of FILLER_PATTERNS) {
    if (pattern.test(text)) r.warn(where, `filler phrasing ${pattern} — say something specific`);
  }
}

function checkRefs(r, where, refs, sources, { min = 1 } = {}) {
  if (!Array.isArray(refs) || refs.length < min) {
    r.error(where, `needs at least ${min} reference${min === 1 ? '' : 's'}`);
    return;
  }
  const seen = new Set();
  refs.forEach((ref, i) => {
    const at = `${where} refs[${i}]`;
    if (ref && typeof ref === 'object' && 'text' in ref) {
      r.warn(at, `legacy free-text ref "${ref.text}" — convert to { src, ch, sec }`);
      return;
    }
    const source = sources[ref?.src];
    if (!source) return r.error(at, `unknown source "${ref?.src}"`);
    const chapter = source.chapters[ref.ch];
    if (!chapter) return r.error(at, `${ref.src} has no chapter ${ref.ch}`);
    if (ref.sec !== undefined) {
      if (!isText(String(ref.sec))) return r.error(at, 'empty section');
      if (source.sectionMode === 'title' && !chapter.sections?.includes(ref.sec))
        r.error(at, `${ref.src} ch.${ref.ch} has no section "${ref.sec}"`);
      if (source.sectionMode === 'number' && chapter.sections && !(String(ref.sec) in chapter.sections))
        r.error(at, `${ref.src} ch.${ref.ch} has no section ${ref.sec}`);
    }
    const dedupe = `${ref.src}|${ref.ch}|${ref.sec ?? ''}`;
    if (seen.has(dedupe)) r.warn(at, 'duplicate reference');
    seen.add(dedupe);
  });
}

function checkQuiz(r, where, quiz) {
  if (!quiz || typeof quiz !== 'object') return r.error(where, 'missing quiz');
  if (!isText(quiz.q)) r.error(where, 'quiz.q is empty');
  if (!Array.isArray(quiz.choices) || quiz.choices.length !== 4) return r.error(where, 'quiz needs exactly 4 choices');
  if (quiz.choices.some((c) => !isText(c))) r.error(where, 'quiz has an empty choice');
  if (new Set(quiz.choices.map((c) => c.trim().toLowerCase())).size !== 4) r.error(where, 'quiz choices must be distinct');
  if (!Number.isInteger(quiz.answer) || quiz.answer < 0 || quiz.answer > 3) r.error(where, `quiz.answer must be 0..3 (got ${quiz.answer})`);
  if (!isText(quiz.why)) r.error(where, 'quiz.why is empty');
  else if (quiz.why.length < 60) r.warn(where, 'quiz.why should explain why the answer is right and the tempting option is wrong');
  const lengths = quiz.choices.map((c) => c.length);
  const answerLen = lengths[quiz.answer] ?? 0;
  const othersMax = Math.max(...lengths.filter((_, i) => i !== quiz.answer));
  if (answerLen > othersMax * 1.8 && answerLen > 40)
    r.warn(where, 'correct choice is much longer than the distractors (gives the answer away)');
}

function checkCard(r, card, where, sources) {
  if (!KEBAB.test(card.id ?? '')) r.error(where, `invalid id "${card.id}" (kebab-case)`);
  for (const field of CARD_TEXT_FIELDS) {
    if (!isText(card[field])) r.error(where, `missing ${field}`);
    else checkFiller(r, `${where}.${field}`, card[field]);
  }
  if (!DIFFICULTIES.includes(card.difficulty)) r.error(where, `difficulty must be one of ${DIFFICULTIES.join('/')}`);
  if (isText(card.phrase) && /^["“”']|["“”']$/.test(card.phrase.trim()))
    r.error(where, 'phrase must not include surrounding quotes (the UI adds them)');
  if (isText(card.title) && /^BONUS/i.test(card.title)) r.error(where, 'title must not carry a BONUS prefix');
  if (!Array.isArray(card.types) || card.types.length < 2) r.warn(where, 'types should list at least 2 variations');
  if (!Array.isArray(card.details) || card.details.length < 3) r.warn(where, 'details should have 3–5 deeper notes');
  else {
    if (card.details.length > 6) r.warn(where, 'details should be at most 6 notes');
    card.details.forEach((d, i) => (isText(d) ? checkFiller(r, `${where}.details[${i}]`, d) : r.error(where, `details[${i}] is empty`)));
  }
  if (isText(card.meaning) && card.meaning.length < 50) r.warn(where, 'meaning is too thin to define the concept');
  if (isText(card.example) && card.example.length < 60) r.warn(where, 'example should be concrete (numbers, components, a scenario)');
  checkQuiz(r, where, card.quiz);
  checkRefs(r, where, card.refs, sources);
}

function checkGuided(r, g, where, cardIds, categoryIds, sources) {
  if (!KEBAB.test(g.id ?? '')) r.error(where, `invalid id "${g.id}"`);
  if (!isText(g.title)) r.error(where, 'missing title');
  if (!categoryIds.has(g.category)) r.error(where, `unknown category "${g.category}"`);
  if (!DIFFICULTIES.includes(g.difficulty)) r.error(where, 'invalid difficulty');
  if (!Array.isArray(g.tags) || !g.tags.length) r.warn(where, 'add tags');
  if (!Array.isArray(g.concepts) || g.concepts.length < 3) r.warn(where, 'link at least 3 concept cards in `concepts`');
  (g.concepts ?? []).forEach((c) => !cardIds.has(c) && r.error(where, `concept "${c}" is not a card id`));
  checkRefs(r, where, g.refs, sources);
  if (!Array.isArray(g.steps) || !g.steps.length) return r.error(where, 'needs steps');
  if (g.steps.length < 10)
    r.warn(
      where,
      `only ${g.steps.length} steps — a complete walkthrough covers scope, estimates, API, data, architecture, deep dives, failures, wrap-up`,
    );
  const names = new Set();
  g.steps.forEach((s, i) => {
    const at = `${where} step ${i + 1}`;
    if (!isText(s.name)) r.error(at, 'missing name');
    if (/^\s*\d+\./.test(s.name ?? '')) r.error(at, 'step names must not be numbered (the UI numbers them)');
    if (names.has(s.name)) r.error(at, `duplicate step name "${s.name}"`);
    names.add(s.name);
    const pts = s.points ?? [];
    if (!Array.isArray(pts) || !pts.length) r.error(at, 'needs points');
    pts.forEach((p, j) => (isText(p) ? checkFiller(r, `${at} point ${j + 1}`, p) : r.error(at, `point ${j + 1} is empty`)));
    if (s.diagram !== undefined) {
      if (!isText(s.diagram)) r.error(at, 'empty diagram');
      else if (s.diagram.includes('\\n')) r.error(at, 'diagram contains a literal "\\n"; use real line breaks');
      else if (s.diagram.split('\n').some((line) => [...line].length > 76)) r.warn(at, 'diagram lines must be at most 76 characters wide');
    }
  });
  if (!isText(g.summary)) r.error(where, 'missing summary');
}

function checkPractice(r, p, where) {
  if (!isText(p.prompt)) r.error(where, 'missing prompt');
  if (!isText(p.summary)) r.error(where, 'missing summary');
  if (!Array.isArray(p.stages) || !p.stages.length) return r.error(where, 'needs stages');
  if (p.stages.length < 5)
    r.warn(where, `only ${p.stages.length} questions — cover scope, estimation, API/data, architecture, a deep dive and failure handling`);
  p.stages.forEach((s, i) => {
    const at = `${where} q${i + 1}`;
    if (!isText(s.q)) r.error(at, 'missing question');
    if (!isText(s.sample)) r.error(at, 'missing sample answer');
    if (!Array.isArray(s.keywords) || s.keywords.length < 2) r.error(at, 'needs at least 2 keywords');
    (s.keywords ?? []).forEach((k, j) => {
      const opts = Array.isArray(k) ? k : [k];
      if (!opts.length || opts.some((o) => !isText(o))) r.error(at, `keyword ${j + 1} is empty`);
    });
    // The model answer must itself earn the points it asks for; otherwise a keyword is mis-specified.
    if (isText(s.sample) && Array.isArray(s.keywords) && s.keywords.length) {
      const { missing } = analyzeAnswer(s.sample, s.keywords);
      if (missing.length) r.warn(at, `sample answer does not match its own keywords: ${missing.join(', ')}`);
    }
  });
}

/**
 * Validate the whole content registry.
 * @param {{modules, designs, categories, sources}} content
 * @param {{strict?: boolean}} options
 */
export function validateContent({ modules, designs, categories, sources }, { strict = false, partial = false, knownCardIds = [] } = {}) {
  const r = makeReporter();
  const cardIds = new Set();
  const moduleIds = new Set();
  const answerSlots = [0, 0, 0, 0];

  if (!partial && (!Array.isArray(modules) || !modules.length)) r.error('modules', 'no modules');
  (modules ?? []).forEach((m, mi) => {
    const where = `module ${m.id ?? mi}`;
    if (!KEBAB.test(m.id ?? '')) r.error(where, 'invalid id');
    if (moduleIds.has(m.id)) r.error(where, 'duplicate module id');
    moduleIds.add(m.id);
    if (!isText(m.title)) r.error(where, 'missing title');
    if (!isText(m.summary)) r.error(where, 'missing summary');
    if (!Array.isArray(m.cards) || !m.cards.length) return r.error(where, 'module has no cards');
    const moduleSlots = [0, 0, 0, 0];
    m.cards.forEach((card, ci) => {
      const at = `card ${card.id ?? `${m.id}[${ci}]`}`;
      if (cardIds.has(card.id)) r.error(at, 'duplicate card id');
      cardIds.add(card.id);
      checkCard(r, card, at, sources);
      if (Number.isInteger(card.quiz?.answer)) {
        answerSlots[card.quiz.answer] += 1;
        moduleSlots[card.quiz.answer] += 1;
      }
    });
    if (m.cards.length >= 4 && Math.max(...moduleSlots) > Math.ceil(m.cards.length / 2))
      r.warn(where, `quiz answers bunch in one position (A/B/C/D = ${moduleSlots.join('/')}); vary the correct option`);
  });

  const totalQuizzes = answerSlots.reduce((a, b) => a + b, 0);
  const maxShare = totalQuizzes ? Math.max(...answerSlots) / totalQuizzes : 0;
  if (!partial && totalQuizzes >= 20 && maxShare > 0.4)
    r.warn('quizzes', `answer positions are skewed (A/B/C/D = ${answerSlots.join('/')}); vary the correct option`);

  const categoryIds = new Set((categories ?? []).map((c) => c.id));
  const designIds = new Set();
  (designs ?? []).forEach((d, di) => {
    const g = d.guided;
    const where = `design ${g?.id ?? di}`;
    if (!g) return r.error(where, 'module must export `guided`');
    if (designIds.has(g.id)) r.error(where, 'duplicate design id');
    designIds.add(g.id);
    checkGuided(r, g, where, new Set([...cardIds, ...knownCardIds]), categoryIds, sources);
    if (d.practice) checkPractice(r, d.practice, `practice ${g.id}`);
    else r.warn(where, 'no practice set');
  });

  if (strict) {
    r.errors.push(...r.warnings.map((w) => `[strict] ${w}`));
    r.warnings.length = 0;
  }
  return {
    errors: r.errors,
    warnings: r.warnings,
    stats: {
      modules: moduleIds.size,
      cards: cardIds.size,
      designs: designIds.size,
      practice: (designs ?? []).filter((d) => d.practice).length,
      answerSlots,
    },
  };
}
