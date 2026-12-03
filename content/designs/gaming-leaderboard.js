/** Design Leaderboard. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'gaming-leaderboard',
  title: 'Design Leaderboard',
  category: 'data-analytics',
  difficulty: 'medium',
  tags: ['leaderboard', 'ranking', 'redis', 'streams', 'top-k'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.2: Leaderboard' },
    { text: 'Acing SDI Ch.17: Top Products Dashboard' },
    { text: 'DDIA Ch.10/11: Batch and Stream Processing' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a system that shows top players/scores globally, by region, or among friends.',
        'Clarify whether ranking must be realtime or can lag by seconds/minutes.',
      ],
    },
    {
      name: 'Requirements',
      points: [
        'Functional: submit score, get user rank, get top K, get nearby ranks, support daily/weekly/all-time boards.',
        'Non-functional: low-latency reads, high write volume, eventual consistency acceptable for some boards.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'ScoreEvent(user_id, score, game_id, timestamp), UserBestScore, LeaderboardPeriod, RankEntry.',
        'For Redis sorted set: key = leaderboard:{game}:{period}, member = user_id, score = best_score.',
      ],
    },
    {
      name: 'Architecture',
      points: [
        'Score service validates and writes score events.',
        'Stream workers update leaderboard materialized views.',
        'Read API serves top K/rank from Redis sorted sets or a specialized store.',
      ],
      diagram: `Game Client → Score API → Score Event Store
                         │
                         └─► Stream / Queue → Aggregation Workers → Redis Sorted Sets
                                                      │
Read API → Top K / Rank / Around Me ─────────────────┘`,
    },
    {
      name: 'Write path',
      points: [
        'On score submit, validate score, write immutable score event, update user best score if higher, publish event.',
        'Worker updates sorted set for affected leaderboards.',
      ],
    },
    {
      name: 'Read path',
      points: [
        'Top K is fast using sorted-set range queries.',
        'User rank is sorted-set rank lookup.',
        'Around-me view fetches rank ± N entries.',
      ],
    },
    {
      name: 'Scaling',
      points: [
        'Partition by game_id, region, period, or score bucket depending on access pattern.',
        'For massive boards, use approximate top K or hierarchical aggregation.',
      ],
    },
    {
      name: 'Correctness and cheating',
      points: [
        'High scores may need anti-cheat validation, server-side score verification, or delayed publication until validation completes.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Redis sorted sets are simple and fast but memory-heavy.',
        'Database queries are durable but slower at rank operations.',
        'Stream-based materialization adds lag but protects read latency.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would store score events durably, maintain leaderboard read models asynchronously, use Redis sorted sets for top K and rank queries, partition by game/period/region, and monitor update lag plus hot leaderboard keys.',
      ],
    },
  ],
  summary:
    'Leaderboard design is a derived-data problem: durable score events as source of truth, sorted-set/materialized rankings for fast reads, and careful handling of hot boards, validation, and update lag.',
};

export const practice = {
  prompt: 'Design a leaderboard for a game that supports top K, user rank, and weekly rankings.',
  stages: [
    {
      q: 'What should you clarify?',
      sample:
        'Clarify global vs friends leaderboard, realtime freshness, score update rate, ranking rules, periods, anti-cheat, and read/write scale.',
      keywords: ['global', 'friends', 'freshness', 'ranking', 'anti-cheat'],
    },
    {
      q: 'What is the core data model?',
      sample:
        'Store immutable score events as source of truth and maintain derived leaderboard entries such as Redis sorted sets per game/period/region.',
      keywords: ['score events', 'source of truth', 'derived', 'sorted set'],
    },
    {
      q: 'How do reads work?',
      sample: 'Top K is a sorted-set range query. User rank is a rank lookup. Around-me fetches a window around the user rank.',
      keywords: ['top K', 'rank lookup', 'around me', 'sorted set'],
    },
    {
      q: 'How do you scale hot leaderboards?',
      sample:
        'Partition by game/period/region, cache hot top-K results, use hierarchical aggregation, or approximate for extremely large leaderboards.',
      keywords: ['partition', 'cache', 'hierarchical', 'approximate'],
    },
  ],
  summary:
    'Clarify global vs friends leaderboard, realtime freshness, score update rate, ranking rules, periods, anti-cheat, and read/write scale. Store immutable score events as source of truth and maintain derived leaderboard entries such as Redis sorted sets per game/period/region. Top K is a sorted-set range query. User rank is a rank lookup. Around-me fetches a window around the user rank. Partition by game/period/region, cache hot top-K results, use hierarchical aggregation, or approximate for extremely large leaderboards.',
};
