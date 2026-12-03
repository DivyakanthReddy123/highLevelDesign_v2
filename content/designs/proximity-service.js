/** Design Maps / Nearby Search. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'proximity-service',
  title: 'Design Maps / Nearby Search',
  category: 'location',
  difficulty: 'hard',
  tags: ['geospatial', 'nearby', 'quadkey', 'geohash', 'ranking'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.2: Proximity Service / Google Maps' }, { text: 'DDIA Ch.2: Graph-like Data Models' }],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a service that returns nearby places, drivers, restaurants, or friends around a latitude/longitude with filters and ranking.',
      ],
    },
    {
      name: 'Clarifying questions',
      points: [
        'Ask object type, update frequency, search radius, ranking criteria, freshness, consistency, privacy, scale, and whether routing/navigation is in scope.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Update object location, search nearby objects within radius, filter by category/status, rank by distance/popularity/availability, and return paginated results.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Low latency nearby queries, high write rate for moving objects, privacy controls, approximate results acceptable in many consumer scenarios, and availability across regions.',
      ],
    },
    {
      name: 'Indexing strategy',
      points: [
        'Use geohash/quadkey/S2 cells to map coordinates into spatial cells.',
        'Query the user cell plus neighboring cells, then filter exact distance and rank results.',
      ],
    },
    {
      name: 'Architecture',
      points: [
        'Location update service writes latest location to a location store and geospatial index.',
        'Nearby API converts query coordinate to cells, fetches candidates, filters, ranks, and returns results.',
      ],
      diagram: `Mobile Client → Location Update API → Location Store
                         │
                         └─► Geo Index by Cell

Nearby Request → Nearby API → Cell Lookup → Candidate Filter → Ranker`,
    },
    {
      name: 'Data model',
      points: [
        'EntityLocation(entity_id, lat, lng, status, updated_at, cell_id), CellIndex(cell_id → entity ids), PlaceMetadata, SearchFilters.',
        'For moving entities, keep TTLs so stale locations expire.',
      ],
    },
    {
      name: 'Read path',
      points: [
        'Compute query cell at chosen precision.',
        'Fetch objects from that cell and neighbors.',
        'Use Haversine/exact distance to filter by radius, then rank and paginate.',
      ],
    },
    {
      name: 'Write path',
      points: [
        'For moving objects, update current location and move entity between cells if it crosses boundaries.',
        'Use TTL/heartbeat to remove stale or offline entities.',
      ],
    },
    {
      name: 'Scaling and hot spots',
      points: [
        'Dense city cells can become hot.',
        'Use smaller cells, split hot cells, cache popular place searches, or shard by cell_id plus suffix.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Larger cells reduce index overhead but fetch too many candidates.',
        'Smaller cells improve precision but require checking more neighboring cells and more frequent updates.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would use a geospatial cell index like geohash/S2, store latest entity locations with TTL, query neighboring cells, filter by exact distance, rank by product criteria, and split hot cells in dense areas.',
      ],
    },
  ],
  summary:
    'Nearby search is about geospatial indexing. Convert lat/lng to cells, query neighboring cells, filter exact distance, rank candidates, and handle hot dense cells plus stale moving locations.',
};

export const practice = {
  prompt: 'Design a nearby search service for restaurants, drivers, or places around a user location.',
  stages: [
    {
      q: 'What should you clarify?',
      sample:
        'Clarify entity type, update frequency, search radius, filters, ranking, privacy, freshness, and whether routing/navigation is in scope.',
      keywords: ['entity', 'update frequency', 'radius', 'filters', 'privacy'],
    },
    {
      q: 'How do you index locations?',
      sample:
        'Use geohash/S2/quadkey cells. Store entity IDs by cell, query the current cell and neighboring cells, then filter by exact distance.',
      keywords: ['geohash', 'S2', 'cell', 'neighbors', 'distance'],
    },
    {
      q: 'How do writes work for moving entities?',
      sample: 'Update latest location, move entity between cells when needed, and use TTL/heartbeat so stale offline entities disappear.',
      keywords: ['latest location', 'move cells', 'TTL', 'heartbeat'],
    },
    {
      q: 'How do you handle dense hot areas?',
      sample: 'Use smaller cells, split hot cells, shard cell IDs with suffixes, cache popular place queries, and monitor per-cell QPS.',
      keywords: ['smaller cells', 'split hot cells', 'shard', 'cache', 'per-cell QPS'],
    },
  ],
  summary:
    'Clarify entity type, update frequency, search radius, filters, ranking, privacy, freshness, and whether routing/navigation is in scope. Use geohash/S2/quadkey cells. Store entity IDs by cell, query the current cell and neighboring cells, then filter by exact distance. Update latest location, move entity between cells when needed, and use TTL/heartbeat so stale offline entities disappear. Use smaller cells, split hot cells, shard cell IDs with suffixes, cache popular place queries, and monitor per-cell QPS.',
};
