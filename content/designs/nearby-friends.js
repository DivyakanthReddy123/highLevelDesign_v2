/** Design Nearby Friends: live friend locations over WebSocket and pub/sub (Xu Vol. 2 ch. 2). */
export const guided = {
  id: 'nearby-friends',
  title: 'Design Nearby Friends',
  category: 'location',
  difficulty: 'hard',
  tags: ['WebSocket', 'Redis pub/sub', 'fan-out', 'consistent hashing', 'TTL'],
  concepts: [
    'back-of-envelope',
    'realtime-delivery',
    'queue-pubsub-log',
    'fanout',
    'delivery-semantics',
    'consistent-hashing',
    'service-discovery',
    'ttl-eviction',
    'sharding',
    'geospatial-indexing',
  ],
  refs: [
    { src: 'xu2', ch: 2 },
    { src: 'xu1', ch: 5 },
    { src: 'ddia', ch: 11, sec: 'Messaging Systems' },
    { src: 'acing', ch: 6, sec: '6.7' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'An opt-in feature: a user who grants location access sees a list of friends who are geographically close, each with the distance and the time that distance was last updated (Facebook’s Nearby Friends is the model).',
        '“Nearby” means within 5 miles, and the threshold is configurable. Distance is straight-line, ignoring a river or a road network that makes the real trip longer.',
        'The list refreshes every few seconds. A friend who has been inactive for more than 10 minutes disappears instead of showing a last known location.',
        'Location history is stored for other uses such as machine learning, although the live feature never reads it.',
        'Scale: 1 B users, 10% of whom use the feature. Privacy laws such as GDPR and CCPA are set aside for this interview (Xu’s simplification), and friend management stays with the existing app.',
        'Unlike the proximity service, whose business locations are static, every active user’s location changes constantly: this is a message-passing problem, not an indexing one.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Low latency: a friend’s move should reach the list without noticeable delay.',
        'Reliable overall, but an occasional lost update is acceptable, because the same friend reports again within 30 s. DDIA makes the same point about periodic sensor readings.',
        'Eventual consistency: replicas of the location store may disagree for a few seconds.',
        'Phones have flaky connections and tight power budgets, so a client can hold one connection to the backend, not one per friend.',
        'Throughput: millions of small pushes per second, so the routing layer, not storage, is the hard part.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Assumptions (Xu): 1 B users × 10% = 100 M daily users of the feature; 10% of them, 10 M, are online at once; each reports every 30 s; 400 friends on average, all using the feature; 20 nearby friends per page.',
        'Why 30 s: walking speed is about 3–4 mph, so a person covers ~0.025–0.033 miles (40–55 m) in 30 s, nothing next to a 5-mile radius (our arithmetic on Xu’s figures).',
        'Location updates: 10 M ÷ 30 s ≈ 333 K/s, which Xu rounds to 334 K/s.',
        'Fan-out: if 10% of the 400 friends are online and nearby, each update goes to ~40 friends, so 334 K × 40 ≈ 13.4 M pushes/s. Xu rounds this up to 14 M.',
        'Location cache: 10 M active users × at most 100 B ≈ 1 GB, which fits on one Redis server; the ~333 K writes/s are the problem, not the size.',
        'Location history: at the peak rate a full day would add ~29 B rows; at ~32 B per row (user_id, latitude, longitude, timestamp; assumed) that is ~0.9 TB/day, an upper bound because concurrency is lower off-peak (our arithmetic). The store must be write-optimized and scale out.',
      ],
    },
    {
      name: 'API',
      points: [
        'The server must push friends’ locations the moment they arrive, so each client holds one persistent WebSocket connection. Xu sketches the backend before the API for this reason: plain request/response HTTP cannot push.',
        'Periodic location update, client → server: { latitude, longitude, timestamp }; no response.',
        'Friend location update, server → client: { friendId, latitude, longitude, timestamp } for each friend who moved within the radius.',
        'Initialization: the client sends { latitude, longitude, timestamp } on connect and receives its nearby friends’ locations.',
        'subscribe { friendId } returns that friend’s latest { latitude, longitude, timestamp } if active; unsubscribe { friendId } returns nothing. The app calls them when a friend is added or removed, or opts in or out of sharing.',
        'Everything else (adding friends, editing profiles) is ordinary HTTP on the API servers.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Location cache (Redis): user_id → { latitude, longitude, timestamp }, one entry per active user. Its TTL equals the 10-minute inactivity timeout and every update renews it, so inactive users expire on their own.',
        'Why not a database: the feature needs only the current location, it need not be durable, and Redis gives fast reads and writes plus TTL. If an instance dies, an empty replacement refills from the update stream within a cycle or two, a tradeoff Xu accepts.',
        'Location history: rows of (user_id, latitude, longitude, timestamp), a heavy write load that must scale horizontally. Cassandra fits; a relational database would have to be sharded by user_id.',
        'User database: profiles (user_id, username, profile URL) and friendships, too big for one relational instance, so sharded by user_id. At this scale another team probably owns it behind an internal API, which changes nothing in function or performance.',
        'In memory only: each WebSocket connection handler keeps its user’s latest location in a variable, so distance checks never read the cache. Each user also has a pub/sub channel, named after the user, which holds subscribers, not data.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Peer-to-peer, where each phone keeps a connection to every active friend nearby, fails on mobile because of flaky links and battery. A shared backend instead receives every active user’s updates, finds the friends who should get each one, and forwards it unless they are beyond the radius.',
        'Load balancer: in front of the stateless RESTful API servers and the stateful WebSocket servers.',
        'RESTful API servers: stateless HTTP for auxiliary work such as friends and profiles, auto-scaled on CPU, load or I/O.',
        'WebSocket servers: stateful; each client keeps one persistent connection to one of them. They push in-radius friend updates and seed a newly connected client with its nearby friends.',
        'Redis pub/sub is the routing layer: each user publishes to their own channel, and the connection handlers of their online friends subscribe to it. Channels are cheap, and a modern Redis server with GBs of memory holds millions of them.',
      ],
      diagram: `                        Mobile users
               WebSocket │          │ HTTP
                         ▼          ▼
                       Load balancer
               ┌─────────┘          └───────────┐
               ▼                                ▼
      WebSocket servers                 RESTful API servers
      (stateful, one connection         (stateless: friends,
       per client)                       profiles, auth)
               │                                │
   ┌───────────┼───────────┬────────────┐       │
   ▼ append    ▼ set, TTL  ▼ pub/sub    ▼ read  ▼ read, write
 Location    Location    Redis         User database
 history DB  cache       pub/sub       (profiles, friendships)
             (Redis)     (channel per user)`,
    },
    {
      name: 'Periodic location update flow',
      points: [
        'Steps 1–2: the client sends its location over its WebSocket, and the load balancer hands it to the server that holds that connection.',
        'Steps 3–5, in parallel: append the location to the history database; write it to the location cache, renewing the TTL, and keep it in the handler’s variable; publish it to the user’s own channel.',
        'Step 6: pub/sub broadcasts the message to every subscriber, which are the connection handlers of the user’s online friends, spread over many WebSocket servers.',
        'Steps 7–8: each friend’s handler computes the distance between the new location and its own user’s location, held in its variable. Within the radius it pushes the location and the last-updated timestamp to the friend’s phone; otherwise it drops the update.',
        'Xu’s example: User 1’s friends are Users 2, 3 and 4, and User 5’s are Users 4 and 6. User 1’s update reaches the handlers of Users 2, 3 and 4 through User 1’s channel, while User 4 also hears User 5. On average one update means ~40 distance checks and pushes.',
      ],
      diagram: `User 1 ─location─► WebSocket server (User 1’s connection handler)
           ┌───────────────┬──────┴────────┐    steps 3–5 in parallel
           ▼ append        ▼ set, new TTL  ▼ publish
   Location history    Location cache   Redis pub/sub: User 1’s channel
                                           │ broadcast to subscribers
                        ┌──────────────────┼─────────────────┐
                        ▼                  ▼                 ▼
                 User 2’s handler   User 3’s handler  User 4’s handler
                        │ distance ≤ 5 miles → push; otherwise drop
                        ▼                  ▼                 ▼
                     User 2             User 3            User 4`,
    },
    {
      name: 'Deep dive: WebSocket servers and client initialization',
      points: [
        'Adding WebSocket servers is easy; removing one is not, because it holds live connections. The load balancer first marks it as draining and stops routing new connections to it, and the node is retired once its connections have ended or a generous timeout has passed. Deploying new software to these servers needs the same care, and most cloud load balancers handle draining well.',
        'Initialization: on startup the client opens a long-lived WebSocket connection (modern runtimes hold many with a small memory footprint) and sends its location. The handler writes it to the location cache and to its variable, loads all of the user’s friends from the user database, and batch-reads their locations from the cache; inactive friends are simply absent, thanks to the TTL.',
        'It then computes each distance and returns the in-radius friends’ profiles, locations and timestamps, subscribes to every friend’s channel, and publishes the user’s own location.',
        'It subscribes to inactive friends too: an idle channel costs a little memory on the pub/sub server and no CPU or I/O until the friend comes online, and the backend never has to track friends coming and going.',
        'Decision: stateful WebSocket servers with draining, and subscriptions to all friends at connect time. Cost: slow scale-in and deploys, memory spent on channels that may never carry a message, and a burst of re-initializations whenever a server dies and its clients reconnect elsewhere (our inference).',
      ],
    },
    {
      name: 'Deep dive: the routing layer and its size',
      points: [
        'Redis pub/sub is a light message bus: a channel appears on first subscribe and costs a small hash table and linked list to track subscribers, and a message published to a channel with no subscribers is dropped at almost no cost. Nothing is persisted, which suits updates that are stale within 30 s anyway.',
        'Memory: 100 M channels (one per feature user) × ~100 subscribed friends × ~20 B of pointers per subscriber = 200 GB, so about 2 servers with 100 GB each.',
        'CPU: at a conservative 100 K subscriber pushes/s per server (a gigabit network, tiny messages), ~13.4 M pushes/s need ~134 servers; Xu’s 140 comes from rounding up to 14 M. Benchmarks would probably cut the count, but CPU, not memory, is the bottleneck, so the layer must be a distributed cluster.',
        'Alternative: Erlang (or Elixir) on the BEAM virtual machine with the OTP libraries, Xu’s preference if the team has the skills. A process takes about 300 B, so each of the 10 M active users can be a process that receives its user’s updates and subscribes to its friends’ processes; idle processes use no CPU. A distributed Erlang application would replace both the WebSocket service and the pub/sub cluster.',
        'Decision: a distributed Redis pub/sub cluster sized for CPU, roughly 100 or more nodes. Cost: a large stateful fleet to operate, and no delivery guarantee, since a message published during an outage or a channel move is lost. Erlang would be easier to run, but it is niche and good Erlang engineers are hard to hire.',
      ],
    },
    {
      name: 'Deep dive: distributing channels on a hash ring',
      points: [
        'Channels are independent, so shard them by the publisher’s user_id. To keep hundreds of servers manageable, add service discovery such as etcd or ZooKeeper: a small key-value store holding /config/pub_sub_ring = ["p_1", "p_2", "p_3", "p_4"], with an API to edit it and a way for clients to watch it.',
        'Publishers and subscribers, both WebSocket servers, hash a channel’s name onto the ring to find its server, which is consistent hashing (Xu Vol. 1 ch. 5). Each WebSocket server caches the ring in memory and watches for changes, so the lookup costs no network call.',
        'The cluster is stateful even though messages are not: each channel’s subscriber list lives on its server, and when a channel moves every subscriber must unsubscribe on the old server and resubscribe on the new one. Treat it like a storage cluster and over-provision for the daily peak instead of resizing it every day as one would a stateless tier.',
        'Resizing, for example adding p_5 and p_6, moves many channels and triggers a wave of resubscriptions during which some updates are missed. Do it at the quietest hour: provision the servers, update the ring key, then watch the dashboard for a CPU spike on the WebSocket servers.',
        'Replacing a dead server is much cheaper: monitoring pages the on-call operator, who swaps p_1 for p_1_new in the ring. Only that server’s channels move; each handler checks its subscriptions against the new ring and resubscribes where needed.',
        'Decision: consistent hashing over a ring held in service discovery, an over-provisioned cluster, and rare, off-peak resizing. Cost: idle headroom paid for every day, and missed updates whenever channels move.',
      ],
    },
    {
      name: 'Deep dive: friend changes, large friend lists and strangers',
      points: [
        'Adding a friend: the host app fires a callback on the client, which asks the WebSocket server to subscribe to the new friend’s channel; the server replies with the friend’s latest location and timestamp if they are active. Removing a friend unsubscribes the same way, and so does a friend opting in or out of sharing.',
        'Users with many friends: friendships are bidirectional with a hard cap (Facebook’s is 5,000), unlike a follower model where a celebrity has millions. A long list’s subscribers are spread over many WebSocket servers, and the extra load on the one pub/sub server holding the channel is diluted across 100+ servers, so there is no hotspot.',
        'Nearby random person (extra credit): add a pool of channels, one per geohash cell. A handler computes its user’s geohash and publishes the location to that cell’s channel, and everyone in the cell except the sender receives it.',
        'People near a cell edge would miss each other, so each client subscribes to its own cell and the 8 cells around it, as in the proximity service.',
        'Decision: client callbacks for friend changes, no special path for large friend lists, and geohash channels for strangers. Cost: a geohash channel’s load follows population density, so a downtown cell at rush hour carries far more traffic than any one user’s channel (our inference).',
      ],
    },
    {
      name: 'Scaling the data layer',
      points: [
        'API servers are stateless and auto-scale on CPU, load or I/O.',
        'Location cache: 10 M entries of at most 100 B fit on one server, but ~333 K writes/s is too much for one. Each user’s entry is independent, so shard by user_id across several Redis servers, each with a standby replica that is promoted if the primary fails.',
        'Location history: shard by user_id, which spreads the writes evenly and is easy to operate; Cassandra partitions this way natively.',
        'User database: shard profiles and friendships by user_id, and read friend lists through the owning team’s internal API.',
        'At 10× concurrency (100 M online) pushes reach ~134 M/s, about 1,300 pub/sub servers at 100 K pushes/s each, and the WebSocket fleet grows tenfold, while the cache only needs more shards for ~3.3 M writes/s. The cheapest lever is the update interval: 60 s instead of 30 s halves every rate (our extrapolation).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Location cache shard lost: promote its standby; failing that, start an empty instance and let the 30-second updates refill it. Friends may miss an update cycle or two, which the requirements accept.',
        'WebSocket server crash: its clients reconnect through the load balancer to another server and rerun initialization (cache write, friend load, batch read, subscriptions). Other users are unaffected, because subscriptions belong to individual connection handlers.',
        'Pub/sub server down: monitoring alerts the on-call operator, who replaces the node in the ring; WebSocket servers are notified and resubscribe the affected channels. Updates published to that server in the meantime are lost, within the occasional-loss rule.',
        'Location history database slow or down: it is off the critical path and written in parallel with the publish, so buffer or drop history writes rather than delay live updates (our suggestion).',
        'Silent phones: a client that dies or loses signal stops renewing its TTL, so after 10 minutes it disappears from friends’ lists, which is the required behavior.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'End-to-end update latency, p50 and p99, from a client’s send to a friend’s receipt (metrics chosen for this design; the chapter names only dashboards and alerts).',
        'Pushes per second and CPU per pub/sub server against the ~100 K/s planning figure, and the share of channels per server, to catch an uneven ring.',
        'WebSocket servers: open connections, connections per server, reconnect rate and CPU during resubscription waves.',
        'Location cache: writes per second per shard (~333 K/s in total) and the number of live keys, which is the number of active users.',
        'Staleness: the share of friends on screen whose last update is older than two intervals (60 s); a rise outside a planned resize means updates are being lost, and a dead pub/sub node must page someone at once.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: one WebSocket connection per client to stateful servers; a Redis location cache with TTL, sharded by user_id; a write-optimized history store; Redis pub/sub with one channel per user, sized for CPU and spread over a consistent-hash ring held in service discovery; subscriptions to all friends at connect time.',
        'Tradeoffs accepted: occasional lost updates (nothing is persisted, and moves and outages drop messages), an over-provisioned stateful pub/sub fleet that is resized rarely, memory for idle channels, and straight-line distance only.',
        'Next steps: Erlang as the routing layer if the team has the skills, geohash channels for nearby strangers, adaptive update intervals, and privacy controls once GDPR and CCPA are in scope.',
      ],
    },
  ],
  summary:
    'Nearby Friends shows each user the friends within 5 miles, updated every few seconds, for 10 M concurrent users (10% of 100 M daily users of a 1 B-user app). Each reports every 30 s, ≈ 333 K updates/s, and with ~40 online nearby friends each the backend makes ~13–14 M pushes/s. Every client holds one WebSocket connection to a stateful server. On each update the server appends history (Cassandra), refreshes the user’s entry in a Redis location cache whose TTL expires inactive users, and publishes to the user’s own Redis pub/sub channel; each subscribed friend’s connection handler computes the distance and pushes the update only if it is within the radius. On connect, a handler loads the friends, batch-reads their cached locations and subscribes to all their channels. Pub/sub is CPU-bound (~134 servers at 100 K pushes/s each, against ~200 GB of memory), so channels are spread on a consistent-hash ring kept in service discovery; the cluster is over-provisioned and resized off-peak because moving channels forces resubscriptions. Occasional lost updates are accepted, and Erlang is a strong alternative routing layer.',
};

export const practice = {
  prompt:
    'Design the backend for a “Nearby Friends” feature in a social app with 1 B users. 10% of them use the feature, 10 M are online at once, and each phone reports its location every 30 seconds.',
  stages: [
    {
      q: 'What do you clarify before designing, and how does this problem differ from a proximity service?',
      sample:
        'Nearby means within 5 miles, configurable, measured as straight-line distance; the list shows each friend’s distance and last-updated time and refreshes every few seconds; friends inactive for 10 minutes disappear; location history is stored. Scale is 1 billion users with 10% using the feature. Unlike business locations in a proximity service, user locations change constantly, so the hard part is passing updates between friends with low latency, accepting occasional lost updates and eventual consistency.',
      keywords: [
        ['5 miles', 'radius', 'mile'],
        ['straight-line', 'straight line'],
        ['inactive', '10 minutes'],
        'history',
        ['latency', 'fast'],
        ['occasional', 'eventual', 'lost'],
      ],
    },
    {
      q: 'Estimate the location update rate and how many updates the backend forwards per second.',
      sample:
        '10% of 1 billion users is 100 million daily users, and 10% of those, 10 million, are online at once. Each reports every 30 seconds, so 10 million ÷ 30 ≈ 333 thousand updates per second. With 400 friends each and about 10% of them online and nearby, every update goes to about 40 friends, so the backend forwards roughly 13 to 14 million updates per second.',
      keywords: [
        ['10 million', 'concurrent'],
        ['30 seconds', '30 s'],
        ['333', '334', 'per second'],
        ['400 friends', '400'],
        ['40 friends', '10%'],
        ['14 million', '13 million', 'forward'],
      ],
    },
    {
      q: 'Which protocol and messages does the client use, and where does each kind of location data live?',
      sample:
        'The client keeps one WebSocket connection, because the server has to push friends’ updates: it sends periodic updates with latitude, longitude and timestamp, receives friends’ updates, gets its nearby friends’ locations on initialization, and asks to subscribe or unsubscribe when friends change. Current locations live in a Redis cache keyed by user ID with a TTL matching the inactivity timeout, so inactive users expire. History goes to a write-heavy store such as Cassandra, and profiles and friendships stay in a user database sharded by user ID.',
      keywords: [
        'websocket',
        ['latitude', 'longitude', 'timestamp'],
        ['subscribe', 'unsubscribe'],
        ['redis', 'location cache'],
        ['ttl', 'expire'],
        ['cassandra', 'history'],
      ],
    },
    {
      q: 'Walk through what happens when a user’s location changes.',
      sample:
        'The client sends the update over its WebSocket connection, and the server holding that connection writes it to the location history database, updates the location cache and the handler’s variable, and publishes it to the user’s own Redis pub/sub channel, all in parallel. Pub/sub broadcasts the message to every subscriber, which are the connection handlers of the user’s online friends. Each handler computes the distance to its own user and, if it is within 5 miles, pushes the new location and timestamp to that friend; otherwise it drops the update.',
      keywords: [
        'websocket',
        ['history', 'location cache'],
        ['publish', 'channel'],
        ['subscriber', 'broadcast'],
        ['distance', 'radius', '5 miles'],
        ['drop', 'push'],
      ],
    },
    {
      q: 'How many Redis pub/sub servers do you need, and how do WebSocket servers find the server for a channel?',
      sample:
        'Memory is small: 100 million channels with about 100 subscribers each at 20 bytes per subscriber is 200 GB, about 2 servers. CPU is the bottleneck: at a conservative 100,000 pushes per second per server, 13 to 14 million pushes per second need roughly 130 to 140 servers, so we need a distributed cluster. Channels are sharded by user ID with consistent hashing; the hash ring is stored in service discovery such as etcd or ZooKeeper, and each WebSocket server keeps a local copy and watches for changes.',
      keywords: [
        ['200 gb', 'memory'],
        ['cpu', 'bottleneck'],
        ['140', '100,000', 'servers'],
        ['consistent hashing', 'hash ring'],
        ['service discovery', 'etcd', 'zookeeper'],
        ['local copy', 'watch'],
      ],
    },
    {
      q: 'Why is the pub/sub cluster hard to resize, and what happens when a pub/sub or cache server fails?',
      sample:
        'Messages are not stored, but each channel’s subscriber list is, so when channels move to new servers every subscriber must resubscribe, causing a wave of requests and some missed updates; we over-provision and resize only at the daily low. Replacing a dead pub/sub server is cheaper because only its channels move: the operator updates the hash ring and handlers resubscribe. A lost cache shard is replaced by its standby or an empty instance that refills from new updates within a cycle or two, which the occasional-loss requirement allows.',
      keywords: [
        ['subscriber list', 'stateful'],
        ['resubscribe', 'resubscription'],
        ['over-provision', 'headroom'],
        ['hash ring', 'ring'],
        ['standby', 'replica'],
        ['refill', 'empty', 'warm'],
      ],
    },
  ],
  summary:
    'I would connect every client to a stateful WebSocket server and route updates through Redis pub/sub with one channel per user. 10 M concurrent users reporting every 30 s make ~333 K updates/s, and with ~40 online nearby friends each, ~13–14 M pushes/s. On each update the server appends history to Cassandra, refreshes the user’s entry in a Redis location cache whose TTL expires inactive users, and publishes to the user’s channel; friends’ connection handlers receive it, compute the distance and push it only within 5 miles. On connect, a handler loads the friends, batch-reads their cached locations and subscribes to all their channels. Pub/sub is CPU-bound, about 130–140 servers against only ~200 GB of memory, so I spread channels on a consistent-hash ring held in service discovery, over-provision the cluster and resize it off-peak, because moving channels forces resubscriptions. Occasional lost updates are acceptable; Erlang is a strong alternative routing layer.',
};
