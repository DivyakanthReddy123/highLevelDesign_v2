/** Design Google Maps: location updates, navigation with ETA and map rendering (Xu Vol. 2 ch. 3). */
export const guided = {
  id: 'google-maps',
  title: 'Design Google Maps',
  category: 'location',
  difficulty: 'hard',
  tags: ['map tiles', 'routing tiles', 'CDN', 'Cassandra', 'ETA'],
  concepts: [
    'back-of-envelope',
    'geospatial-indexing',
    'cdn',
    'object-storage',
    'caching-layers',
    'data-modeling',
    'sharding',
    'cap-pacelc',
    'partitioned-log',
    'realtime-delivery',
  ],
  refs: [
    { src: 'xu2', ch: 3 },
    { src: 'ddia', ch: 2, sec: 'Graph-Like Data Models' },
    { src: 'ddia', ch: 6, sec: 'Partitioning by Hash of Key' },
    { src: 'acing', ch: 13, sec: '13.1' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'A simplified Google Maps for 1 B daily active users, mostly on phones, with three features: user location updates, navigation with ETA, and map rendering.',
        'Road data comes from several external sources and authorities, terabytes of it raw, and we may assume we have it.',
        'Traffic conditions are in scope, because ETAs are only accurate with them, and the system supports several travel modes (driving, walking, bus).',
        'Multi-stop directions are nice to have but not the focus; business places and photos are out of scope.',
        'For a sense of scale, Xu cites Google Maps in March 2021: 1 B daily users, 99% coverage of the world and 25 M daily updates of location information.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Accuracy: users must never get wrong directions. A route need not be the fastest possible and navigation may take a little latency, but it must be correct.',
        'Smooth navigation: the map renders smoothly on the client while the user pans, zooms and drives.',
        'Data and battery: the phone should send and download as little as possible, which drives client-side batching, CDN tiles and vector tiles.',
        'Availability and scalability: the usual requirements. A location is stale as soon as the next one arrives, so the location store favors availability over consistency.',
      ],
    },
    {
      name: 'Map 101',
      points: [
        'Positioning: latitude says how far north or south a point is, longitude how far east or west. Map projection flattens the 3-D globe onto a 2-D plane (Mercator, Peirce quincuncial, Gall–Peters, Winkel tripel), and almost every projection distorts the real geometry.',
        'Geocoding turns an address into coordinates (1600 Amphitheatre Parkway, Mountain View, CA → 37.423021, -122.083739); reverse geocoding goes the other way. One method is interpolation over street networks that geographic information systems (GIS) map onto coordinates.',
        'Geohashing for tiles: treat the earth as a flat 20,000 km × 10,000 km surface, split it into 4 grids of 10,000 × 5,000 km labeled 00, 01, 10 and 11, and keep splitting each grid (5,000 × 2,500 km next) until a size threshold. This design uses it to name map tiles.',
        'Tiling: the map is cut into tiles, one set per zoom level, and the client downloads only the tiles around the user and stitches them into a mosaic. Fully zoomed out, one 256 × 256 pixel tile shows the whole world, so the client never pulls detail it cannot display.',
        'Routing tiles: route search (variants of Dijkstra or A*) runs on a graph of intersections (nodes) and roads (edges), and its cost grows with graph size, so the world’s road graph is cut into grids, one small graph per grid with references to the tiles its roads lead into, loaded on demand. Map tiles are PNG images; routing tiles are binary files of road data.',
        'Hierarchical routing tiles: usually three levels: small tiles with local roads, larger tiles with arterial roads between districts, and big tiles with only the highways between cities and states. Edges cross levels (a freeway entrance links a local street node to a freeway node), so a cross-country route stays mostly on coarse tiles.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Tiles at zoom 21: 4^21 ≈ 4.4 trillion tiles × ~100 KB per 256 × 256 PNG ≈ 440 PB. Xu’s text says “about 4.3 trillion” once, but his own table (4,398,046,511,104) and arithmetic use 4.4 trillion.',
        'About 90% of the surface is ocean, desert, lake or mountain, which compresses well, so cut 80–90%: 44–88 PB, call it 50 PB. Each lower zoom level has 4× fewer tiles, so the total is 50 + 50/4 + 50/16 + … ≈ 67 PB, which Xu rounds up to ~100 PB. Road data and routing tiles are terabytes, and tile metadata is negligible.',
        'Navigation time: 1 B users × 35 minutes a week = 35 B minutes a week ≈ 5 B minutes a day.',
        'Location updates: a GPS fix sent every second would be 5 B × 60 = 300 B requests a day ÷ 10^5 s ≈ 3 M QPS (3.5 M with 86,400 s). Sending 15 s of fixes per request cuts that to 3 M ÷ 15 = 200 K QPS, and a 5× peak gives 1 M QPS.',
        'Route requests are far fewer: Xu labels the figure above navigation throughput, but it counts location updates. Assuming ~20-minute trips (assumption), 5 B minutes a day is ~250 M routes a day ÷ 10^5 s ≈ 2.5 K QPS, ~12.5 K at a 5× peak, plus reroutes.',
        'Map data: at 30 km/h with 200 m × 200 m tiles of 100 KB, each 1 km × 1 km block takes 25 tiles (2.5 MB), so an hour costs 30 × 2.5 MB = 75 MB, or 1.25 MB a minute, before client caching. CDN: 5 B minutes × 1.25 MB = 6.25 B MB a day ÷ 10^5 s = 62,500 MB/s, about 300 MB/s for each of 200 POPs.',
      ],
    },
    {
      name: 'API',
      points: [
        'Location updates: POST /v1/locations with locs, a JSON array of (latitude, longitude, timestamp) tuples, sent once per 15 s batch. HTTP with keep-alive is efficient enough for uploads.',
        'Navigation: GET /v1/nav?origin=1355+market+street,SF&destination=Disneyland → the route’s distance, duration, start and end locations, turn instructions, an encoded polyline, the geocoded waypoints and the travel mode.',
        'Map tiles: GET https://cdn.map-provider.com/tiles/9q9hvu.png, the tile named by the geohash of a location at a zoom level (here Google’s headquarters); or first ask a map tile service for the 9 tile URLs around a location (deep dive).',
        'Route and ETA changes during navigation are pushed to the client over a WebSocket (deep dive).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Routing tiles: an offline routing tile processing service turns the raw road data (roads with names, county, coordinates), which routing algorithms cannot use as is, into three resolutions of tiles. Each tile is a serialized adjacency list of nodes and edges plus references to connected tiles, stored as a binary file in object storage such as S3 under its geohash and cached aggressively on the routing servers.',
        'Why not a database for tiles: the full set of adjacency lists is too large to hold in memory, and storing nodes and edges as rows would use a database as expensive storage while needing none of its features.',
        'User locations: Cassandra, keyed by (user_id, timestamp) with user_id as the partition key and timestamp as the clustering key; the value is the lat/lng plus user_mode (active) and navigation_mode (driving). DDIA describes this layout: hash the first key column to pick a partition, sort by the rest.',
        'Geocoding database: place → lat/lng in a key-value store such as Redis, since reads are frequent and writes rare. It converts origin and destination into coordinates before route planning.',
        'Precomputed map images: drawing an area’s roads on every request would be heavy and redundant, so tiles are rendered once per zoom level and served by a CDN backed by cloud storage such as S3.',
        'Also in the final design: a traffic database fed by the traffic update service, and a store of actively navigating users for adaptive ETA.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Three paths: the location service records batched updates, the navigation service plans routes, and map tiles come from a CDN in front of precomputed images.',
        'Location service: the client records fixes and sends them every t seconds, t configurable; the service writes them to the user location database. The stream also feeds live traffic, detection of new and closed roads, personalization, and better ETAs and reroutes.',
        'Navigation service: receives origin and destination over HTTP through the load balancer and returns a reasonably fast, correct route, reading the geocoding database and the routing tiles.',
        'Map rendering: precomputed tiles per zoom level; the CDN serves each from the nearest point of presence (POP) and fetches from the origin only the first time a POP is asked for that tile.',
      ],
      diagram: `                         Mobile user
              tiles │                 │ navigation, locations
                    ▼                 ▼
                   CDN          Load balancer
                    │ miss       ┌─────┴──────┐
                    ▼            ▼            ▼
        Precomputed map      Navigation    Location
        images (origin,      service       service
        object storage)       │      │        │ write batches
                              ▼      ▼        ▼
                       Geocoding  Routing   User location DB
                       DB         tiles     (Cassandra)
                                  (object
                                   storage)`,
    },
    {
      name: 'Deep dive: map rendering',
      points: [
        'The client needs new tiles while the user pans and zooms, and when navigation carries the user into a neighboring tile. The ~100 PB set cannot live on the phone, so tiles are fetched on demand by location and zoom level.',
        'Option 1, render tiles on the fly from location and zoom: endless combinations put a huge load on servers and defeat caching. Option 2, pre-generate a static set per zoom level, each tile a fixed grid cell named by its geohash, and serve it from a CDN: only the first request for a tile reaches the origin, and every later one, from any user, is served by the nearest POP (Xu’s figure: ~10 ms instead of ~300 ms).',
        'Zoom levels 0 to 21: level 0 is a single 256 × 256 tile of the world, and each level doubles the tiles in both directions (2 × 2 tiles, 512 × 512 px at level 1; 4 × 4, 1024 × 1024 px at level 2), so 4× the pixels; the client picks the level that matches its viewport.',
        'URLs: the client can compute the geohash for its location and zoom and build the URL itself, which is cheap, but then the scheme is hard-coded in every app on every platform, and changing it means slow, risky releases. A map tile service that returns the 9 URLs around a location (the tile to render and its 8 neighbors) costs one more call and keeps the scheme changeable on the server.',
        'Raster vs vector: with WebGL the server can send vector data (paths and polygons) and the client draws it. Vector data shrinks far more under compression than images do, a large bandwidth saving, and it zooms far more smoothly, because raster images degrade as the client zooms between levels while vectors are redrawn at the new scale.',
        'Decision: pre-generated tiles named by geohash on a CDN, a map tile service if the scheme may change, and vector tiles where the client supports WebGL. Cost: ~100 PB of tiles to precompute and keep current, an extra call per tile set with the tile service, and drawing work moved onto the phone with vectors.',
      ],
    },
    {
      name: 'Deep dive: the location service and its stream',
      points: [
        'Batching: the client records a fix every second but sends one batch every 15 s, and can send less often when the user moves slowly, for example stuck in traffic. That is what turns 3 M QPS into 200 K.',
        'Store: even batched, ~1 M writes/s at peak need a store built for fast writes, a NoSQL key-value or column-oriented database. A location is stale the moment a newer one arrives, so Xu picks availability and partition tolerance under CAP, and Cassandra fits.',
        'Keys: (user_id, timestamp), user_id the partition key and timestamp the clustering key. A user’s points sit together sorted by time, so the latest position and a time range are single-partition reads, and writes spread evenly across nodes by user.',
        'The location service also publishes every update to Kafka. Consumers: the traffic update service (live traffic database), the routing tile processing service (finds new or closed roads and rewrites the affected routing tiles in object storage), a machine-learning service for personalization, and analytics.',
        'Decision: client batching, Cassandra keyed by (user_id, timestamp), and Kafka feeding every downstream consumer. Cost: up to 15 s before the server sees a move (later traffic signals and reroutes), a batch lost if the phone dies before sending (our inference), and derived stores that are only eventually consistent with the stream.',
      ],
      diagram: `Phone ─POST /v1/locations (one 15 s batch)─► LB ─► Location service
                                        write │              │ publish
                                              ▼              ▼
                                  User location DB         Kafka
                                  (Cassandra)                │
      ┌─────────────────┬──────────────────┬─────────────────┴──┐
      ▼                 ▼                  ▼                    ▼
 Traffic update    Routing tile       ML for               Analytics
 → traffic DB      processing →       personalization      → analytics DB
                   routing tiles      → personalization DB`,
    },
    {
      name: 'Deep dive: the navigation service',
      points: [
        'Flow (Xu’s final design): the navigation service geocodes origin and destination through the geocoding service and its database, then passes the coordinates to the route planner service, which calls the shortest-path service, the ETA service and the ranker in turn.',
        'Shortest-path service: takes origin and destination as lat/lng and returns the top-k shortest paths from road structure alone, ignoring traffic. That depends only on a graph that rarely changes, so its results can be cached.',
        'It runs an A* variant over routing tiles: convert both points to geohashes and load their tiles, then expand outward, hydrating neighboring tiles from object storage (or its local cache) and following cross-level links up into highway tiles, until it has a set of best routes.',
        'ETA service: predicts a travel time for each candidate path with machine learning over current and historical traffic. The hard part is forecasting what traffic will look like 10 or 20 minutes ahead.',
        'Ranker: applies the user’s filters (avoid tolls, avoid freeways), orders the routes from fastest to slowest and returns the top k. Updater services keep its inputs fresh from the Kafka stream: routing tile processing folds new roads and closures into the tiles, and traffic update turns active users’ locations into live traffic data.',
        'Decision: separate the static, cacheable shortest-path search from traffic-dependent ETAs and from ranking. Cost: several internal calls per route request, and a cached path stays wrong until the tile pipeline has absorbed a road closure (our inference).',
      ],
      diagram: `Phone ─GET /v1/nav─► Navigation service ───► Geocoding service
                            │                    │ address → lat/lng
                            ▼                    ▼
                   Route planner service     Geocoding DB (Redis)
          ┌─────────────────┼──────────────────────┐
          ▼ 1 top-k paths   ▼ 2 ETA per path       ▼ 3 filter and rank
   Shortest-path service   ETA service            Ranker (avoid tolls,
          │ A* over tiles   │ read                 freeways) → top k
          ▼                 ▼
   Routing tiles          Traffic DB ◄─ traffic update ◄─ Kafka stream
   (object storage)`,
    },
    {
      name: 'Deep dive: adaptive ETA and rerouting',
      points: [
        'To keep ETAs current and reroute around trouble, the server must track every actively navigating user and quickly find the ones a traffic change affects, among millions of routes.',
        'Naive: store each user’s route as its list of routing tiles (user_1: r_1, r_2, …, r_k) and, for an incident in r_2, scan every row for r_2. With n users and routes of m tiles that is O(n × m) per incident.',
        'Better: for each user, store the current tile, the tile one level up that contains it, and so on up the hierarchy until a tile also contains the destination: user_1, r_1, super(r_1), super(super(r_1)), …. Only users whose last, largest tile contains the incident’s tile are affected; everyone else is ruled out with one containment check.',
        'When traffic clears, nobody learns that the old route is open again. One fix: keep all candidate routes per navigating user, recompute their ETAs regularly, and notify the user when a route with a shorter ETA appears.',
        'Decision: one hierarchical-tile row per active user, plus periodic recomputation of candidate routes. Cost: the largest tiles are big, so the check can flag users whose actual route avoids the incident, and recomputing candidates for millions of drivers is a steady compute bill (our inference).',
      ],
    },
    {
      name: 'Deep dive: pushing route changes to clients',
      points: [
        'Conditions change mid-trip, so the server needs a reliable way to push new routes and ETAs to the phone. The options are mobile push notifications, long polling, WebSocket and server-sent events (SSE).',
        'Mobile push notifications carry a tiny payload (at most 4,096 bytes on iOS) and do not reach web clients.',
        'Long polling works, but WebSocket is generally preferred because it has a much lighter footprint on servers.',
        'WebSocket vs SSE: both can push. WebSocket is bidirectional, which future features such as last-mile delivery may need.',
        'Decision: WebSocket for pushes during navigation, while location uploads stay on batched HTTP POSTs. Cost: a stateful connection per navigating user, so connection servers need draining on deploys and clients need reconnect logic (our inference, as in Nearby Friends).',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Location writes: ~1 M/s at peak land on a Cassandra cluster partitioned by user_id, which spreads them evenly; capacity grows by adding nodes.',
        'Map tiles: ~62.5 GB/s of tile traffic is served by ~200 POPs at ~300 MB/s each, and the origin sees only each POP’s first request per tile. The ~100 PB tile set does not grow with users, only with map detail.',
        'Routing: routing servers keep hot tiles in memory, hierarchical tiles keep long routes off street-level detail, and popular shortest paths are cached because the graph rarely changes.',
        'Stream: Kafka decouples consumers, so a slow analytics or machine-learning consumer falls behind without slowing location writes.',
        'At 10× users: ~10 M location writes/s at peak and ~625 GB/s of tiles. The cheapest levers are a longer batch interval (30 s halves the write rate) and vector tiles (smaller payloads), not new storage (our extrapolation).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Location database node down: Cassandra keeps accepting writes on the remaining replicas, the availability Xu chose it for. Clients keep their batch and retry, so at worst some points arrive late (general practice).',
        'Kafka consumer down: it resumes from its last offset. Meanwhile live traffic goes stale, so ETAs lean on historical patterns and accuracy drops (our inference).',
        'CDN POP or origin trouble: tiles are static, so other POPs and the phone’s own tile cache keep the map on screen; only tiles never fetched before are at risk.',
        'Routing tile store slow: routing servers plan from tiles already in their local cache, and cold tiles stall route planning, so keep popular regions warm (general practice).',
        'WebSocket drop mid-trip: the phone keeps following the route it already has, reconnects, and receives the current route and ETA again (general practice).',
        'Bad road data is the worst failure, because accuracy is the first requirement: validate tiles from the processing pipeline before publishing them, since one bad tile misroutes everyone who crosses it (our suggestion).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Location ingest: updates per second against ~200 K average and ~1 M peak, batch sizes, and delay from fix to Kafka (metrics chosen for this design; the chapter defines none).',
        'Kafka consumer lag for the traffic update and routing tile services, because lag means stale traffic and stale roads.',
        'Navigation: route-request p99 per stage (geocoding, shortest path, ETA, ranking) and the hit ratio of the routing-tile cache.',
        'ETA accuracy: predicted against actual arrival times per region; drift points to stale traffic data or a model problem.',
        'Tiles and pushes: CDN hit ratio, origin requests, bytes per navigation minute against the 1.25 MB budget, and reroute push latency over WebSocket.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: batched location uploads into Cassandra keyed by (user_id, timestamp) and streamed through Kafka; precomputed, geohash-named tiles on a CDN, vector where possible; hierarchical routing tiles in object storage behind an A*-based shortest-path service, with ETA and ranking as separate services; hierarchical tile rows to find users hit by traffic; WebSocket for route changes.',
        'Tradeoffs accepted: up to 15 s of location delay for battery and bandwidth, ~100 PB of precomputed tiles, a tiling scheme hard-coded in clients (or an extra tile-service call), and eventual consistency between locations, traffic data and routing tiles.',
        'Next steps: multi-stop navigation that orders many stops under live traffic for delivery and ride services such as DoorDash, Uber and Lyft (Xu’s suggestion), and better traffic forecasting for ETAs.',
      ],
    },
  ],
  summary:
    'A simplified Google Maps serves 1 B daily users with location updates, navigation with ETA, and map rendering, while keeping directions accurate and phone data and battery low. Users navigate 5 B minutes a day: a GPS fix every second would be ~3 M QPS, so clients batch 15 s of fixes per request, 200 K QPS on average and 1 M at peak. The location service writes batches to Cassandra keyed by (user_id, timestamp), favoring availability, and publishes them to Kafka for traffic, road-change detection, personalization and analytics. Map tiles are precomputed per zoom level (4^21 ≈ 4.4 trillion tiles at level 21, ~100 PB in all), named by geohash and served from a CDN; vector tiles save bandwidth. Navigation geocodes the endpoints, finds top-k paths with A* over hierarchical routing tiles in object storage, predicts ETAs from live and historical traffic, and ranks routes against the user’s filters. For rerouting, each driver is stored with their tile and its parent tiles, so a jam is checked against the largest tile only, and changes reach the phone over WebSocket.',
};

export const practice = {
  prompt:
    'Design a simplified Google Maps for 1 B daily active users on mobile: location updates, navigation with ETA, and map rendering, with traffic-aware routes.',
  stages: [
    {
      q: 'Which features and constraints do you pin down for a simplified Google Maps?',
      sample:
        'Three features for 1 billion daily users on phones: location updates, navigation with ETA, and map rendering. Road data comes from external sources as terabytes of raw data, traffic must be considered for accurate ETAs, and several travel modes are supported; multi-stop routes, business places and photos are out of scope. The key constraints are accuracy, meaning never a wrong direction, smooth rendering, and low data and battery use on the phone.',
      keywords: [
        ['location update', 'location'],
        ['navigation', 'eta'],
        ['map rendering', 'rendering', 'tiles'],
        'traffic',
        ['accuracy', 'accurate'],
        ['battery', 'data usage'],
      ],
    },
    {
      q: 'Estimate the tile storage and the location-update QPS, with and without client batching.',
      sample:
        'At zoom level 21 there are about 4.4 trillion tiles, and at 100 KB each that is 440 PB; mostly empty areas compress well, so call it 50 PB, and the lower levels add a quarter each time for about 67 PB, roughly 100 PB as a planning number. Navigation totals 1 billion users × 35 minutes a week, about 5 billion minutes a day. A fix every second would be 300 billion requests a day, about 3 million QPS; batching 15 seconds of fixes per request gives 200,000 QPS, and 5× at peak is 1 million.',
      keywords: [
        ['4.4 trillion', 'trillion'],
        ['440 pb', '440'],
        ['100 pb', '67 pb', 'petabyte'],
        ['5 billion minutes', 'billion minutes'],
        ['batch', 'batching'],
        ['200,000', '1 million', 'peak'],
      ],
    },
    {
      q: 'Define the location and navigation APIs, and say where routing tiles and user locations are stored.',
      sample:
        'POST /v1/locations carries a batch of latitude, longitude and timestamp tuples over HTTP keep-alive, and GET /v1/nav takes an origin and a destination and returns distance, duration, steps and a polyline. Routing tiles are serialized adjacency lists stored as binary files in object storage, organized by geohash and cached on the routing servers. User locations go to Cassandra with user_id as the partition key and timestamp as the clustering key, so a user’s latest position and history are cheap to read.',
      keywords: [
        ['post', 'locations'],
        ['nav', 'origin', 'destination'],
        ['object storage', 's3'],
        'geohash',
        'cassandra',
        ['partition key', 'clustering key'],
      ],
    },
    {
      q: 'How do map tiles reach the phone, and why not render them on demand?',
      sample:
        'Rendering tiles on the fly for every location and zoom level would overload the servers and defeat caching, so tiles are pre-generated per zoom level and named by geohash. The client computes the geohash for its location and zoom, or asks a map tile service for the 9 surrounding tile URLs, and downloads the tiles from a CDN, which fetches each tile from origin storage only once per POP. Vector tiles compress better than PNG images and zoom more smoothly, so they cut data usage further.',
      keywords: [
        ['pre-generated', 'precomputed', 'static'],
        ['zoom level', 'zoom'],
        'geohash',
        ['cdn', 'pop'],
        ['map tile service', 'url'],
        ['vector', 'webgl'],
      ],
    },
    {
      q: 'How does the navigation service compute a route, and how do you find the users a traffic jam affects?',
      sample:
        'The navigation service geocodes the origin and destination into coordinates, then the route planner asks the shortest-path service for the top-k paths, which runs an A* variant over routing tiles loaded from object storage, climbing into highway tiles for long trips. The ETA service predicts a time for each path from live and historical traffic, and the ranker applies filters such as avoiding tolls and returns the fastest routes. For rerouting, each navigating user is stored with their current tile and its ever larger parent tiles up to one containing the destination, so only users whose largest tile contains the jam need attention instead of a scan of every route.',
      keywords: [
        ['geocode', 'geocoding'],
        ['shortest-path', 'shortest path'],
        ['routing tile', 'tiles'],
        'eta',
        ['ranker', 'filter'],
        ['parent tile', 'largest tile', 'hierarchy'],
      ],
    },
    {
      q: 'Why batch location updates and pick an available store, how do route changes reach the phone, and what happens when parts of the pipeline fail?',
      sample:
        'Batching 15 seconds of fixes cuts location traffic fifteenfold and saves battery and data, at the cost of up to 15 seconds of delay. Locations go stale within seconds, so Cassandra’s availability matters more than consistency, and if a consumer of the Kafka stream falls behind, only traffic and road updates lag. Route changes are pushed over WebSocket, because push notifications carry only 4 KB and do not reach web clients, and long polling costs more server resources. Tiles are static on a CDN, so a POP or origin problem is masked by other POPs and the phone’s own tile cache.',
      keywords: [
        ['batch', 'batching'],
        ['availability', 'cassandra'],
        ['kafka', 'consumer'],
        'websocket',
        ['push notification', 'long polling'],
        ['cdn', 'cache'],
      ],
    },
  ],
  summary:
    'I would build three paths. Location: phones batch 15 s of GPS fixes per request, so 5 B navigation minutes a day become ~200 K QPS (1 M at peak) instead of ~3 M; the location service writes them to Cassandra keyed by (user_id, timestamp), choosing availability, and publishes to Kafka for traffic, road-change detection, personalization and analytics. Map rendering: tiles are precomputed per zoom level, about 4.4 trillion at level 21 and ~100 PB in all after compression, named by geohash and served from a CDN, with vector tiles to save bandwidth. Navigation: the service geocodes origin and destination, the route planner gets top-k paths from an A* search over hierarchical routing tiles in object storage, the ETA service predicts times from live and historical traffic, and the ranker applies filters such as avoiding tolls. For rerouting I store each driver with their tile and its parent tiles, so a jam is checked against one large tile per driver, and I push route changes over WebSocket.',
};
