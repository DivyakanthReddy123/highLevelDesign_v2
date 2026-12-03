/** Design Search Autocomplete. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'search-autocomplete',
  title: 'Design Search Autocomplete',
  category: 'web-social',
  difficulty: 'hard',
  tags: ['trie', 'ranking', 'batch', 'cache'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.1: Search Autocomplete' }, { text: 'Acing SDI: Autocomplete/Typeahead' }],
  steps: [
    {
      name: 'Problem understanding',
      points: ['Return top suggestions as users type prefixes, usually under very low latency.'],
    },
    {
      name: 'Requirements',
      points: [
        'Functional: top K suggestions for prefix, popularity ranking, filter unsafe terms.',
        'Non-functional: low latency, high read QPS, freshness can be slightly delayed.',
      ],
    },
    {
      name: 'Data structure',
      points: [
        'Trie or prefix index can serve prefix lookup.',
        'Weighted suggestions store popularity scores.',
        'For web scale, generate index offline and serve from memory/cache.',
      ],
    },
    {
      name: 'Architecture',
      points: [
        'Collect search logs, aggregate counts, filter/moderate, build weighted trie/index, deploy to serving nodes.',
        'Query service returns top suggestions.',
      ],
      diagram: `Search Logs → Batch/Stream Aggregator → Moderation → Index Builder
                                                   │
Client → Autocomplete API → In-memory Prefix Index ┘`,
    },
    {
      name: 'Tradeoffs',
      points: [
        'Realtime updates are fresher but complex.',
        'Batch updates are simpler and stable.',
        'Trie is fast for prefix queries but can consume memory.',
      ],
    },
  ],
  summary:
    'I would serve autocomplete from an in-memory prefix index/weighted trie, build it from logs with filtering and ranking, and update periodically unless realtime freshness is required.',
};

export const practice = {
  prompt: 'Design search autocomplete/typeahead.',
  stages: [
    {
      q: 'What are the requirements?',
      sample:
        'Return top K suggestions for a prefix with very low latency; suggestions ranked by popularity/relevance and filtered for safety.',
      keywords: ['top K', 'prefix', 'low latency', 'ranking'],
    },
    {
      q: 'What data structure fits?',
      sample: 'Trie or prefix index with weights. At scale, serve from memory and update from batch/stream pipeline.',
      keywords: ['trie', 'prefix index', 'weights', 'memory'],
    },
    {
      q: 'How is the index built?',
      sample: 'Collect logs, aggregate counts, filter/moderate, build index, deploy to serving nodes.',
      keywords: ['logs', 'aggregate', 'filter', 'index builder'],
    },
    {
      q: 'What tradeoff matters?',
      sample: 'Freshness vs complexity. Batch updates are simpler; realtime updates are fresher but harder.',
      keywords: ['freshness', 'batch', 'realtime'],
    },
  ],
  summary:
    'Return top K suggestions for a prefix with very low latency; suggestions ranked by popularity/relevance and filtered for safety. Trie or prefix index with weights. At scale, serve from memory and update from batch/stream pipeline. Collect logs, aggregate counts, filter/moderate, build index, deploy to serving nodes. Freshness vs complexity. Batch updates are simpler; realtime updates are fresher but harder.',
};
