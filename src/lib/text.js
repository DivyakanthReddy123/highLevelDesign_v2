/**
 * Text helpers shared by the UI and the practice scorer.
 * Pure functions only: no DOM access, safe to import from Node tests.
 */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape a value for safe interpolation into HTML text or attribute values. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * Normalize free text for keyword matching:
 * lowercase, drop apostrophes, treat hyphens/slashes as spaces,
 * keep decimal points inside numbers ("99.9"), split a number from a unit
 * written against it ("300K" → "300 k", "10GB" → "10 gb"), collapse whitespace.
 */
export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Remove the suffix of a plural, past tense or -ing form; the first rule that applies wins. */
function stripSuffix(w) {
  if ((w.endsWith('ies') || w.endsWith('ied')) && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('es') && w.length > 4 && /(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/**
 * Very small suffix stemmer so "replicas" matches "replica", "sharding" matches "shard" and
 * "released", "releases" and "releasing" all match "release". A final "e" is dropped from stems
 * longer than four letters, because the -ed and -ing rules leave none ("released" → "releas").
 */
export function stem(word) {
  const w = String(word);
  if (w.length <= 3) return w;
  const s = stripSuffix(w);
  return s.length > 4 && s.endsWith('e') ? s.slice(0, -1) : s;
}

/** A keyword is either a string or an array of synonyms; the first entry is its display label. */
export function keywordLabel(keyword) {
  return Array.isArray(keyword) ? String(keyword[0]) : String(keyword);
}

function prepare(text) {
  const norm = normalizeText(text);
  const words = norm ? norm.split(' ') : [];
  return { padded: ` ${norm} `, stems: new Set(words.map(stem)) };
}

function matchesOption(answer, option) {
  const k = normalizeText(option);
  if (!k) return false;
  if (answer.padded.includes(` ${k} `)) return true;
  const parts = k.split(' ');
  if (parts.length === 1) return answer.stems.has(stem(parts[0]));
  const meaningful = parts.filter((p) => p.length > 2);
  return meaningful.length > 0 && meaningful.every((p) => answer.stems.has(stem(p)));
}

/** True if the answer mentions the keyword (or any of its synonyms). */
export function matchesKeyword(text, keyword) {
  const answer = prepare(text);
  const options = Array.isArray(keyword) ? keyword : [keyword];
  return options.some((option) => matchesOption(answer, option));
}

/**
 * Score a free-text answer against expected keywords.
 * @returns {{hits: string[], missing: string[], coverage: number}}
 */
export function analyzeAnswer(text, keywords = []) {
  const answer = prepare(text);
  const hits = [];
  const missing = [];
  for (const keyword of keywords) {
    const options = Array.isArray(keyword) ? keyword : [keyword];
    (options.some((option) => matchesOption(answer, option)) ? hits : missing).push(keywordLabel(keyword));
  }
  return { hits, missing, coverage: keywords.length ? hits.length / keywords.length : 0 };
}

/** Split a paragraph into sentences without breaking on "e.g." or decimals. Used for legacy string bodies. */
export function splitSentences(paragraph) {
  const text = String(paragraph ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return [];
  const DOT = String.fromCharCode(0xe000); // private-use placeholder protects abbreviation dots while splitting
  const guarded = text.replace(/\b(e\.g|i\.e|vs|etc|approx)\./gi, (m) => m.replaceAll('.', DOT));
  return guarded
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/)
    .map((s) => s.replaceAll(DOT, '.').trim())
    .filter(Boolean);
}
