/**
 * Content access layer. Turns the raw content modules (content/index.js) into
 * indexed, read-only collections the UI can query in O(1).
 * Pure: no DOM access, so the same index is used by the app, the validator and tests.
 */

const freezeAll = (items) => Object.freeze(items.map((item) => Object.freeze(item)));

/** Progress keys are namespaced so a guided design and its practice set can share an id. */
export const progressKey = (kind, id) => `${kind}:${id}`;

export function buildContentIndex({ modules, designs, categories, sources, sourceOrder }) {
  // ---- Fundamentals: modules → flat card list -------------------------------------------
  const cards = [];
  const moduleList = modules.map((module, moduleIndex) => {
    const moduleCards = module.cards.map((card, indexInModule) => {
      const entry = {
        ...card,
        kind: 'card',
        moduleId: module.id,
        moduleTitle: module.title,
        moduleIndex,
        indexInModule,
        moduleSize: module.cards.length,
        globalIndex: cards.length,
      };
      cards.push(entry);
      return entry;
    });
    return { ...module, index: moduleIndex, cards: moduleCards };
  });

  // ---- Designs: guided walkthrough + practice set per design ----------------------------
  const categoryOrder = new Map(categories.map((c, i) => [c.id, i]));
  const sortedDesigns = [...designs].sort(
    (a, b) => (categoryOrder.get(a.guided.category) ?? 99) - (categoryOrder.get(b.guided.category) ?? 99),
  );
  const guided = sortedDesigns.map((d, index) => ({ ...d.guided, kind: 'guided', index }));
  const practice = sortedDesigns
    .filter((d) => d.practice)
    .map((d, index) => ({
      id: d.guided.id,
      title: d.guided.title,
      category: d.guided.category,
      difficulty: d.guided.difficulty,
      tags: d.guided.tags,
      refs: d.guided.refs,
      ...d.practice,
      kind: 'practice',
      guidedId: d.guided.id,
      index,
    }));

  const cardById = new Map(cards.map((c) => [c.id, c]));
  const moduleById = new Map(moduleList.map((m) => [m.id, m]));
  const guidedById = new Map(guided.map((g) => [g.id, g]));
  const practiceById = new Map(practice.map((p) => [p.id, p]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  // ---- Backlinks: which designs apply a concept card ------------------------------------
  const appliedIn = new Map();
  for (const g of guided) {
    for (const conceptId of g.concepts ?? []) {
      if (!appliedIn.has(conceptId)) appliedIn.set(conceptId, []);
      appliedIn.get(conceptId).push(g.id);
    }
  }

  /** Format a structured reference for display. Legacy `{ text }` refs pass through. */
  function formatRef(ref) {
    if (!ref || typeof ref !== 'object') return { text: String(ref ?? '') };
    if (ref.text) return { text: ref.text };
    const source = sources[ref.src];
    if (!source) return { text: `${ref.src} ch. ${ref.ch}` };
    const chapter = source.chapters[ref.ch];
    const chLabel = /^[A-Z]$/.test(String(ref.ch)) ? (chapter?.title ?? `Appendix ${ref.ch}`) : `Ch. ${ref.ch} · ${chapter?.title ?? ''}`;
    let section = '';
    if (ref.sec) {
      section = source.sectionMode === 'number' ? `${ref.sec} ${chapter?.sections?.[ref.sec] ?? ''}`.trim() : ref.sec;
    }
    return { source: source.short, chapter: chLabel, section, text: [source.short, chLabel, section].filter(Boolean).join(' — ') };
  }

  /** Refs sorted by the canonical source order, for consistent "Read more" panels. */
  function sortedRefs(refs = []) {
    const order = new Map(sourceOrder.map((s, i) => [s, i]));
    return [...refs].sort((a, b) => (order.get(a.src) ?? 99) - (order.get(b.src) ?? 99));
  }

  return Object.freeze({
    modules: freezeAll(moduleList),
    cards: freezeAll(cards),
    guided: freezeAll(guided),
    practice: freezeAll(practice),
    categories: freezeAll(categories),
    cardById,
    moduleById,
    guidedById,
    practiceById,
    categoryById,
    appliedIn,
    formatRef,
    sortedRefs,
    sources,
  });
}
