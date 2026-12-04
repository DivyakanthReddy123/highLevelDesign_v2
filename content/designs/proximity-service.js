/** Design a proximity service: nearby business search like Yelp (Xu Vol. 2 ch. 1). */
export const guided = {
  id: 'proximity-service',
  title: 'Design a Proximity Service',
  category: 'location',
  difficulty: 'medium',
  tags: ['geohash', 'quadtree', 'geospatial index', 'read replicas', 'Redis'],
  concepts: [
    'back-of-envelope',
    'geospatial-indexing',
    'stateless-services',
    'replication',
    'replication-lag',
    'sharding',
    'cache-aside',
    'multi-region-dr',
    'encryption-privacy',
    'deployment-strategies',
    'indexing',
    'cache-stampede',
  ],
  refs: [
    { src: 'xu2', ch: 1 },
    { src: 'ddia', ch: 3, sec: 'Other Indexing Structures' },
    { src: 'ddia', ch: 5, sec: 'Leaders and Followers' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Nearby search: the client sends a latitude–longitude pair and a radius, and gets back the businesses inside that circle, as in Yelp’s “restaurants near me”.',
        'The radius is picked in the UI from 0.5, 1, 2, 5 and 20 km, so 20 km is the maximum. Widening the search when too few businesses fall inside is a stretch goal, not a requirement.',
        'Business owners add, update and delete listings. By business agreement a change takes effect the next day, so nothing has to be visible in real time.',
        'Customers open a business’s detail page from the result list.',
        'Users move slowly, so a result page does not need to refresh itself as they walk. Out of scope: the rest of Yelp (reviews, bookings), routing and moving objects such as friends or drivers.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Low latency: the result list must appear quickly. Xu gives no number; a few hundred milliseconds end to end is a reasonable target (assumption).',
        'Data privacy: a user’s location is sensitive data, so the service must comply with laws such as GDPR and CCPA. This later decides where data may be stored.',
        'High availability and scalability: traffic spikes at peak hours in densely populated areas, and the service must absorb those spikes.',
        'Read-heavy: searches and detail views are frequent, while adding, editing and removing businesses is rare.',
        'Eventual consistency is enough: because edits go live the next day, replicas and caches may trail the primary database by hours without breaking any requirement.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Assumptions (Xu): 100 M daily active users, 200 M businesses and 5 searches per user per day.',
        'Search QPS: 100 M × 5 = 500 M searches/day ÷ 10^5 s ≈ 5,000/s. Xu rounds a day (86,400 s) up to 10^5 s throughout the book to simplify arithmetic; with 86,400 s the figure is ≈ 5,800/s, about 16% higher.',
        'Peak: the book gives no peak factor. Assuming 3× at mealtimes, plan for ~15 K searches/s (assumption).',
        'Fan-out: every search reads 9 geohash cells (the user’s cell and its 8 neighbors), so 5,000 searches/s become ~45,000 cell lookups/s, plus one business-object read per candidate.',
        'Index and cache: one (geohash, business_id) row per business is about 200 M × 20 B ≈ 4 GB (assumed row size), the same order as the 1.71 GB quadtree. Caching business IDs at three geohash lengths takes 8 B × 200 M × 3 ≈ 4.8 GB, about 5 GB. Both fit on one server.',
        'Business table: at ~5 KB per business (name, address, hours, category, photo URLs; assumption) it is 200 M × 5 KB ≈ 1 TB before replication, the one table Xu shards. Writes are rare (no figure in the book).',
      ],
    },
    {
      name: 'API',
      points: [
        'GET /v1/search/nearby?latitude=37.776720&longitude=-122.416730&radius=500 → 200 { total, businesses: [business objects] }. latitude and longitude are decimals; radius is optional, in meters, and defaults to 5,000.',
        'Results are paginated: add a limit and a page token (general practice) so a 20 km search in a city returns pages instead of thousands of rows. Xu skips the details but says pagination is worth raising.',
        'A result object carries what the list renders; photos, reviews and the star rating need a separate detail call when the user taps a business.',
        'Business APIs: GET /v1/businesses/{id} returns the details; POST /v1/businesses adds a business; PUT /v1/businesses/{id} updates it; DELETE /v1/businesses/{id} removes it. Owner writes are accepted now and promised for the next day.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'business(business_id PK, address, city, state, country, latitude, longitude), plus the name, category and opening hours that the result list and the filters need.',
        'geospatial_index(geohash, business_id) with a compound primary key: one row per business, for example (32feac, 343), (32feac, 347), (f3lcad, 112). The deep dive explains why not one row per geohash.',
        'A B-tree on that key turns “every business in cell 9q8zn” into one prefix range scan. DDIA describes the same trick: map two dimensions onto one ordered key and an ordinary index serves the query.',
        'Store: a relational database such as MySQL, because the workload is read-heavy and writes are rare (Xu’s choice), deployed as a primary with read replicas.',
        'Caches: a Redis “Geohash” cache maps a geohash to its list of business IDs, and a Redis “Business info” cache maps business_id to the business object.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'One DNS entry point; the load balancer routes by URL path: /v1/search/nearby to the location-based service (LBS) and /v1/businesses/… to the business service.',
        'LBS: finds the businesses around a location. It has no write path, carries the highest QPS (especially at peak hours in dense areas) and is stateless, so it scales horizontally.',
        'Business service: takes owners’ low-volume writes and customers’ detail views, which peak at the same hours as searches.',
        'Database cluster: the primary takes every write and replicas serve reads. Replicas trail the primary, so the LBS can read slightly old data, which is harmless because edits only need to be live the next day.',
        'Both services are stateless: add servers for the mealtime peak, remove them overnight, and spread them across regions and availability zones.',
      ],
      diagram: `                       Client
                         │
                         ▼
                   Load balancer
     /search/nearby      │      /businesses/{id}
          ┌──────────────┴──────────────┐
          ▼                             ▼
  Location-based service         Business service
  (read-only, stateless)         (stateless)
          │ read                  read │      │ write
          ▼                            ▼      ▼
  ┌─────────────────── Database cluster ─────────────────┐
  │   Replica        Replica    ◄──replicate──  Primary   │
  └──────────────────────────────────────────────────────┘`,
    },
    {
      name: 'Nearby search: why plain indexes fail',
      points: [
        'Two-dimensional search: select the businesses whose latitude is within the radius of the user’s latitude and whose longitude is within the radius of the user’s longitude. Without an index that scans all 200 M rows.',
        'An index per column does not rescue it. The latitude range matches a band that circles the globe and the longitude range a strip from pole to pole; each set is huge, and the database must intersect them. DDIA makes the same point: a B-tree or LSM index serves one dimension at a time.',
        'The way out is to map 2-D space onto 1-D keys that an ordinary index can search. Xu splits geospatial indexes into hash-based ones (evenly divided grid, geohash, cartesian tiers) and tree-based ones (quadtree, Google S2, R-tree); all of them divide the map into small areas and index the areas.',
        'Evenly divided grid: fixed-size cells, each business in one cell. Real density is uneven (downtown New York packs a cell while ocean and desert cells stay empty), and finding a cell’s neighbors is awkward. Small cells are wanted where businesses are dense and large ones where they are sparse.',
        'Decision: index cells, not raw coordinates, and choose between geohash and a quadtree, the two Xu recommends for an interview because S2 is hard to explain clearly. Cost: a cell lookup returns candidates, and every candidate still needs an exact distance check.',
      ],
    },
    {
      name: 'Deep dive: geohash',
      points: [
        'Encoding: split the world into four quadrants at the prime meridian and the equator, then keep halving each cell, alternating a longitude bit and a latitude bit, and write the bits in base32 (5 bits per character). Google’s headquarters is 9q9hvu and Facebook’s is 9q9jhr: nearby places share a prefix.',
        'Precision: there are 12 lengths, and proximity search uses 4 to 6. Length 4 is a 39.1 km × 19.5 km cell, 5 is 4.9 km × 4.9 km and 6 is 1.2 km × 609.4 m; longer codes give cells too small to be useful and shorter ones cells too coarse.',
        'Radius to length (Xu’s Table 1.5): 0.5 km → 6; 1 km and 2 km → 5; 5 km and 20 km → 4. A bigger radius needs a shorter code, which means bigger cells.',
        'Boundary issues: a long shared prefix means close, but close does not mean a shared prefix. La Roche-Chalais (u000) and Pomerol (ezzz) lie 30 km apart on either side of the prime meridian with no common prefix, and two points a few meters apart can fall into different cells, so a prefix query on the user’s cell alone misses nearby businesses.',
        'Fixes: query the user’s cell plus its 8 neighbors, whose geohashes can be computed in constant time. If too few businesses come back, drop the last character to widen the cell and query again, repeating until there are enough; returning only what lies inside the radius is the simpler option.',
        'Decision: read the 3 × 3 block of cells at the length the radius dictates, then filter by exact distance. Cost: 9 lookups per search, and the block is much larger than the circle (at 0.5 km, ~6.6 km² of cells for a ~0.8 km² circle; our arithmetic), so most candidates are fetched only to be discarded.',
      ],
    },
    {
      name: 'Deep dive: quadtree and Google S2',
      points: [
        'Quadtree: the root is the whole world, and any node holding more than 100 businesses (a tunable threshold) splits into four quadrants, recursively. Dense cities end up with small leaves and empty areas with large ones, as Yext’s map of Denver shows.',
        'It is an in-memory structure that each LBS server builds at startup, not a database. Memory for 200 M businesses: a leaf holds 4 corner coordinates (32 B) and up to 100 IDs of 8 B (800 B), 832 B in all; an internal node holds the coordinates (32 B) and 4 child pointers (32 B), 64 B. About 2 M leaves and 2 M ÷ 3 ≈ 0.67 M internal nodes give 1.66 GB + 0.04 GB ≈ 1.71 GB.',
        'Building takes O((n/100) × log(n/100)) time, a few minutes for 200 M businesses, and a server that is building serves nothing. Roll out releases a few servers at a time; blue/green also works, but a whole new cluster loading 200 M businesses at once strains the database.',
        'Updates: rebuild servers incrementally (a few return stale results meanwhile), or update in place in O(log n), which needs locking for multi-threaded access and rebalancing when a full leaf must split. Strengths: k-nearest search, such as the 5 nearest gas stations however far away they are, and cells that adapt to density.',
        'Google S2 is also in memory: it maps the sphere onto a 1-D index along a Hilbert curve, a space-filling curve that keeps nearby points mostly near each other in 1-D. Its region cover takes a min level, a max level and a max cell count, so it can cover arbitrary shapes, which suits geofencing (a virtual perimeter such as a school zone). Google Maps and Tinder use S2; Bing Maps, Redis, MongoDB and Lyft use geohash; Elasticsearch supports both geohash and quadtree.',
        'Decision: geohash, as Xu does: no tree to build, radius search for free, and an index update is one row. Pick a quadtree when k-nearest queries or density-adaptive cells matter. Cost: geohash cells have one size per length, so downtown cells return many candidates while rural cells often come back short and need widening.',
      ],
    },
    {
      name: 'Deep dive: the geo index table and sharding',
      points: [
        'Option 1: one row per geohash with a JSON array of business IDs. Updating a business means fetching and scanning the array, inserting means scanning it for duplicates, and the row must be locked against concurrent edits.',
        'Option 2: one row per business under the compound key (geohash, business_id). Adding or removing a business is a single insert or delete, with no locks. Xu recommends this option.',
        'Business table: 200 M detailed rows may not fit on one server, so shard it by business_id. Spreading by ID keeps the shards evenly loaded and is easy to operate.',
        'Geo index: resist the reflex to shard. The table is a few GB and fits in the working set of one modern database server; the limit is CPU and network for reads, not size. Sharding would push routing logic into the application for no technical gain.',
        'Decision: compound-key rows, the business table sharded by business_id, and the geo index unsharded behind a series of read replicas, which are simpler to build and run. Cost: every replica stores the whole index, and a replica can briefly miss a new business, which the next-day rule tolerates.',
      ],
    },
    {
      name: 'Deep dive: caching',
      points: [
        'First ask whether a cache helps. The geo index fits in a database server’s working set, so queries are not I/O-bound and run almost as fast as a cache would, and replicas can add read throughput. Xu advises benchmarking and costing a cache before adding one.',
        'Keys: raw coordinates make poor keys. A phone’s reported position is an estimate that shifts between readings even when the user stands still, and a few steps change it again, so nearly every search would miss. A geohash maps all nearby positions to one cell, hence one key.',
        'Two caches (Xu’s Table 1.12): “Geohash” maps a geohash to the IDs of the businesses in that cell; “Business info” maps business_id to the object the client renders (name, address, image URLs).',
        'Precisions: per Table 1.5 the five radii need only three lengths (0.5 km → 6; 1 and 2 km → 5; 5 and 20 km → 4), so cache geohash_4, geohash_5 and geohash_6. Xu’s caching paragraph states the mapping in reverse (500 m → 4 … 5 km → 6) and lists four radii; that contradicts Table 1.5 and the book’s own walkthrough (500 m → 6), so follow the table.',
        'Memory: each business sits in exactly one cell per length, so the values take 8 B × 200 M × 3 ≈ 4.8 GB, about 5 GB, and the keys are negligible. One Redis server could hold it, but a cluster replicated to every region gives availability and avoids cross-continent round trips.',
        'Decision: cache both maps in a globally replicated Redis cluster, filled cache-aside (on a miss, run the prefix query and store the result with a one-day TTL, as in Xu’s pseudocode) and refreshed by a nightly job to match the next-day promise. Cost: a full copy per region, up to a day of staleness by design, and a nightly refresh that invalidates many keys at once, a load spike on the cache servers that Xu warns about.',
      ],
    },
    {
      name: 'Search and update flows',
      points: [
        'Search, steps 1–4: the client sends latitude 37.776720, longitude -122.416730 and a 500 m radius; the load balancer forwards the request to the LBS, which picks geohash length 6 and lists 9 geohashes, the user’s cell and its 8 neighbors.',
        'Search, steps 5–6: the LBS reads the business IDs for the 9 geohashes from “Geohash” with parallel calls, so latency is about one round trip rather than nine. It loads the objects from “Business info”, computes each distance, drops businesses beyond 500 m, ranks the rest and returns the first page.',
        'Filters such as “open now” or “restaurants only”: small cells keep the candidate list short, so filter after loading the objects, using the opening hours and category stored with each business (Xu’s answer to this follow-up).',
        'Detail view: the business service reads “Business info” and, on a miss, reads a replica and fills the cache, so repeat views never touch the database.',
        'Owner edits: POST, PUT and DELETE go through the business service to the primary, replicas copy the change, and the nightly job refreshes both caches, which is exactly the next-day promise.',
      ],
      diagram: `(1) Client ─lat, long, radius─► Load balancer ─(2) /search/nearby─► LBS
(3) LBS: radius 500 m → geohash length 6
(4) LBS: user’s cell + 8 neighbors = 9 geohashes
(5) LBS ─9 parallel reads─► Redis “Geohash” (geohash → business IDs)
(6) LBS ─batch read─► Redis “Business info” (business_id → object)
    LBS: exact distance, filters, rank, first page ─► Client

Owner ─PUT /v1/businesses/{id}─► Business service ─write─► Primary DB
Primary DB ─replicate─► Replicas ─nightly sync─► both Redis caches
Detail view ─► Business service ─► “Business info” ─miss─► Replica`,
    },
    {
      name: 'Scaling: regions, zones and privacy',
      points: [
        'Run the LBS in several regions and availability zones so users reach a nearby data center: US West users go to US West and European users to Europe, which cuts round trips.',
        'Dense populations such as Japan and Korea can get their own region, or several availability zones, to spread the load (Xu’s example).',
        'Privacy law: where a country requires user data to be stored and used locally, put a region inside that country and use DNS routing to keep all of its requests there.',
        'The geo index and the ~5 GB geohash cache are small, so every region holds a full copy and no search crosses regions.',
        'At 10× the searches (50 K/s, ~450 K cell lookups/s) the data does not grow, only the reads, so add LBS servers and Redis and database replicas per region. If the number of businesses grew 10× instead, the cache would reach ~48 GB and the quadtree ~17 GB, and Redis would need sharding by geohash first (our extrapolation).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'LBS server crash: it holds no state, so health checks take it out of the load balancer and the others absorb its share. With an in-memory quadtree a replacement needs minutes to build before it can serve, so keep spare capacity and admit traffic only after the build.',
        'Geohash cache down: fall back to prefix queries on the geo index replicas, which hold the index in memory, so searches slow down rather than fail; cap concurrency so ~45 K lookups/s do not stampede the replicas (general practice).',
        'Primary database down: searches and detail views carry on from replicas and caches; only owner edits stall. The next-day promise leaves hours to promote a replica before any commitment is missed.',
        'Stale data: replica lag or a failed nightly sync leaves results up to a day old, which the agreement allows; a sync older than a day breaks the promise and must alert.',
        'Region outage: DNS moves users to another region, which already holds full copies of the index and caches. A country whose law keeps data in-country has no such fallback, so that region needs several availability zones.',
        'Bad input: reject a latitude outside ±90°, a longitude outside ±180° or a radius above 20 km with a 400 before any lookup (general practice).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Search latency (p50 and p99) at the LBS per region, split into cell lookups and object loading; the metrics here are our choice, since the chapter has no monitoring section.',
        'Hit ratio and evictions for “Geohash” and “Business info”, and Redis memory per copy against the expected ~5 GB.',
        'CPU and network on the geo index replicas, the bottleneck Xu predicts, plus replication lag.',
        'Result quality: the share of searches that return too few businesses and trigger widening (sparse areas), and the share of candidates the distance filter discards.',
        'Freshness: the age of the last successful nightly sync; page someone when it passes a day, because the next-day promise is then broken.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a stateless read-only LBS and a business service over a primary–replica relational cluster; geohash rows keyed by (geohash, business_id) and replicated, not sharded; the business table sharded by business_id; a 3 × 3 cell search with exact distance ranking; Redis caches keyed by geohash and business_id; regions per geography and per privacy law.',
        'Tradeoffs accepted: up to a day of staleness, fixed cell sizes whatever the density, 9 lookups per search with most candidates discarded, and a full copy of the index and caches in every region.',
        'Next steps: a quadtree or S2 for k-nearest queries and density-adaptive cells, geofencing, ranking by rating and popularity, and real-time listing updates if the business agreement changes.',
      ],
    },
  ],
  summary:
    'A proximity service answers “businesses within r of this point” for 100 M daily users and 200 M businesses: 500 M searches a day ÷ 10^5 s ≈ 5,000 QPS. A stateless, read-only location-based service handles search and a business service handles details and owner edits, over a relational primary–replica cluster; edits go live the next day, so lag is harmless. Plain latitude and longitude indexes serve one dimension at a time, so businesses are indexed by geohash: the radius picks the length (0.5 km → 6, 1–2 km → 5, 5–20 km → 4), and a search reads the user’s cell plus its 8 neighbors to avoid boundary misses, then filters by exact distance and ranks. A quadtree (~1.71 GB in memory, minutes to build) suits k-nearest queries and uneven density. The index is small, so it is replicated rather than sharded; the business table is sharded by business_id. Redis caches geohash → IDs at three lengths (~5 GB) and business_id → object, refreshed nightly. Regions cut latency and keep data in-country where privacy law requires.',
};

export const practice = {
  prompt:
    'Design a proximity service like Yelp’s nearby search for 100 M daily active users and 200 M businesses. Users search within a radius of up to 20 km, and owners’ edits must go live the next day.',
  stages: [
    {
      q: 'Which features and non-functional requirements do you confirm before designing?',
      sample:
        'Users search for businesses around a latitude and longitude within a radius chosen from 0.5, 1, 2, 5 or 20 km; owners add, update and delete businesses, and changes take effect the next day; customers can open a business’s details. The service needs low latency, must absorb peak-hour spikes in dense areas, and must follow privacy laws such as GDPR and CCPA because locations are sensitive. Widening the search when too few results come back is a stretch goal.',
      keywords: [
        'radius',
        ['latitude', 'longitude', 'location'],
        ['next day', 'real time', 'real-time'],
        ['latency', 'fast'],
        ['privacy', 'gdpr', 'ccpa'],
        ['peak', 'dense'],
      ],
    },
    {
      q: 'Estimate the search QPS and the memory needed to cache business IDs by geohash.',
      sample:
        '100 M users × 5 searches a day is 500 M searches; dividing by 10^5 seconds, Xu’s rounded day, gives about 5,000 searches per second, or about 5,800 with 86,400 seconds. Each search reads 9 cells, so the cache sees about 45,000 lookups per second. Every business sits in one cell per geohash length, so caching IDs at three lengths takes 8 bytes × 200 M × 3 ≈ 5 GB, small enough to copy to every region.',
      keywords: [
        ['5,000', '5000', 'per second'],
        ['10^5', '86,400', 'seconds'],
        ['9 cells', 'nine cells', 'neighbor'],
        ['5 gb', 'gigabyte'],
        ['8 bytes', 'bytes'],
        ['three lengths', 'three precisions', 'precision'],
      ],
    },
    {
      q: 'Define the search and business APIs and the tables behind them.',
      sample:
        'GET /v1/search/nearby takes latitude, longitude and an optional radius (default 5,000 m) and returns a paginated list of business objects; GET, POST, PUT and DELETE on /v1/businesses/{id} cover details and owner edits. A business table keyed by business_id holds the details, and a geospatial index table stores one row per (geohash, business_id) under a compound key. Both live in a relational database such as MySQL with a primary and read replicas, since reads dominate.',
      keywords: [
        ['search/nearby', 'nearby'],
        ['latitude', 'longitude'],
        ['paginated', 'pagination', 'page'],
        ['business_id', 'business id'],
        'geohash',
        ['compound key', 'one row'],
      ],
    },
    {
      q: 'Walk through a search for restaurants within 500 m, from the client to the response.',
      sample:
        'The client sends its latitude, longitude and the 500 m radius to the load balancer, which routes /search/nearby to the stateless location-based service. The LBS maps 500 m to geohash length 6, computes the user’s cell and its 8 neighbors, and fetches the business IDs for all 9 cells from the Redis geohash cache in parallel. It then loads the business objects from the business-info cache, computes exact distances, filters and ranks them, and returns the first page.',
      keywords: [
        'load balancer',
        ['location-based service', 'lbs'],
        ['length 6', 'geohash length'],
        ['neighbor', 'neighbors'],
        'parallel',
        ['distance', 'rank'],
      ],
    },
    {
      q: 'Why does a plain latitude–longitude index fail, and how do geohash and a quadtree compare?',
      sample:
        'An index on latitude or longitude narrows only one dimension, so each range returns a huge band of the globe and the two sets must be intersected. Geohash turns a location into a base32 string whose prefix names an ever smaller cell, so a cell becomes one index range; it is simple and an update touches one row, but cells have a fixed size and nearby places can sit across a boundary, so we also query the 8 neighboring cells. A quadtree splits cells until each holds at most 100 businesses, so it adapts to density and supports k-nearest search, but it lives in memory (about 1.71 GB) and takes minutes to build at startup.',
      keywords: [
        ['one dimension', 'intersect'],
        ['base32', 'prefix'],
        ['boundary', 'edge'],
        ['neighbor', 'neighbors'],
        'quadtree',
        ['k-nearest', 'density', 'in memory'],
      ],
    },
    {
      q: 'Should you shard the geospatial index, and what happens when the cache, the primary database or a region fails?',
      sample:
        'No: the geo index is a few GB and fits in one server’s working set, so read replicas spread the load without the application-level routing that sharding needs; only the large business table is sharded by business_id. If the Redis cache fails, the LBS falls back to prefix queries on the replicas, slower but correct. If the primary fails, searches continue from replicas and caches and only owner edits wait, which the next-day rule tolerates. A region outage shifts users by DNS to another region holding a full copy, except where privacy law keeps a country’s data in-country.',
      keywords: [
        ['replica', 'replicas', 'replicate'],
        ['shard', 'sharding'],
        ['working set', 'fits', 'small'],
        ['fall back', 'fallback'],
        ['next day', 'next-day'],
        ['region', 'dns'],
      ],
    },
  ],
  summary:
    'I would split the system into a stateless, read-only location-based service for search and a business service for details and owner edits, over a relational primary–replica cluster. Search runs at about 5,000 QPS (100 M users × 5 a day ÷ 10^5 s). Businesses are indexed by geohash, one (geohash, business_id) row each; the radius picks the length (0.5 km → 6, 1–2 km → 5, 5–20 km → 4), and a search reads the user’s cell plus its 8 neighbors to avoid boundary misses, then computes exact distances and ranks. A quadtree, about 1.71 GB in memory and minutes to build, is the alternative when k-nearest search or density-adaptive cells matter. The index is small, so I replicate it rather than shard it, and shard only the business table by business_id. Redis caches geohash → IDs at three lengths (~5 GB) and business_id → object, refreshed nightly because edits go live the next day. Regions bring users closer and keep data in-country where privacy law requires.',
};
