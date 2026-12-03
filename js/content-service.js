/*
  Content access layer.

  Existing data.js can stay as-is with flat arrays:
    FUNDAMENTALS = [{ id, title, meaning, ... }]

  Future-friendly option for multiple cards under one topic:
    FUNDAMENTALS = [
      {
        id: 'caching', title: 'Caching', category: 'Caching',
        cards: [
          { id: 'intro', title: 'What is caching?', meaning: '...' },
          { id: 'stampede', title: 'Cache stampede', meaning: '...' }
        ]
      }
    ]

  The app automatically flattens nested cards into ids like:
    caching::intro, caching::stampede

  Guided solutions and practice questions already support multiple `steps` / `stages`.
  Add steps/stages in data.js without touching rendering logic.
*/
window.HLD_CONTENT = (() => {
  const { safeArray, unique } = window.HLD_UTILS;
  const config = window.HLD_CONFIG;

  function rawFundamentals() { return safeArray(window.FUNDAMENTALS); }
  function rawGuided() { return safeArray(window.GUIDED_SOLUTIONS); }
  function rawPractice() { return safeArray(window.PRACTICE_QUESTIONS); }
  function detailsMap() { return window.FUNDAMENTAL_DETAILS || {}; }

  function normalizeFundamentals() {
    const out = [];
    rawFundamentals().forEach((topic, topicIndex) => {
      if (Array.isArray(topic.cards) && topic.cards.length) {
        topic.cards.forEach((card, cardIndex) => {
          out.push({
            ...topic,
            ...card,
            id: card.id?.includes('::') ? card.id : `${topic.id}::${card.id || cardIndex + 1}`,
            parentId: topic.id,
            topicTitle: topic.title,
            topicIndex,
            cardIndex,
            category: card.category || topic.category,
            difficulty: card.difficulty || topic.difficulty,
            tags: unique([...(topic.tags || []), ...(card.tags || [])]),
            refs: unique([...(topic.refs || []), ...(card.refs || [])]),
            cards: undefined
          });
        });
      } else {
        out.push({ ...topic, parentId: topic.id, topicTitle: topic.title, topicIndex, cardIndex: 0 });
      }
    });
    return out;
  }

  function collection(section) {
    if (section === 'guided') return rawGuided();
    if (section === 'practice') return rawPractice();
    return normalizeFundamentals();
  }

  function allItems() {
    return [...normalizeFundamentals(), ...rawGuided(), ...rawPractice()];
  }

  function tagsFor(item) {
    return unique([item?.category, ...(item?.tags || []), item?.difficulty]);
  }

  function filteredCollection(section, filter = 'all') {
    const arr = collection(section);
    if (filter === 'all') return arr;
    return arr.filter(item => tagsFor(item).includes(filter));
  }

  function byId(section, id) {
    return collection(section).find(item => item.id === id || item.parentId === id);
  }

  function byAnyId(id) {
    return allItems().find(item => item.id === id || item.parentId === id);
  }

  function detailsFor(item) {
    const map = detailsMap();
    return map[item?.id] || map[item?.parentId] || [];
  }

  function relatedSystems(item) {
    if (item?.related?.length) return item.related;
    return config.relatedSystemMap[item?.id] || config.relatedSystemMap[item?.parentId] || rawGuided().slice(0, 3).map(x => x.title.replace(/^Design\s+/i, ''));
  }

  function homepageCards() {
    const fundamentals = normalizeFundamentals();
    const byKey = id => fundamentals.find(x => x.id === id || x.parentId === id);
    const chosen = config.homeTopicIds.map(byKey).filter(Boolean);
    return chosen.length ? chosen : fundamentals.slice(0, 6);
  }

  function totalCount() {
    return normalizeFundamentals().length + rawGuided().length + rawPractice().length;
  }


  function learningGroups() {
    const fundamentals = normalizeFundamentals();
    const used = new Set();
    const groups = (config.learningOrder || []).map((group, index) => {
      const categories = group.categories || [group.label];
      const cards = fundamentals.filter(card => categories.includes(card.category));
      cards.forEach(card => used.add(card.id));
      return { ...group, index, cards };
    }).filter(group => group.cards.length);

    const unmatched = fundamentals.filter(card => !used.has(card.id));
    if (unmatched.length) groups.push({
      id: 'more',
      label: 'More',
      categories: ['More'],
      index: groups.length,
      cards: unmatched
    });
    return groups;
  }

  return { collection, filteredCollection, allItems, tagsFor, byId, byAnyId, detailsFor, relatedSystems, homepageCards, totalCount, learningGroups };
})();
