/** Design a real-time gaming leaderboard (Xu Vol. 2 ch. 10, DDIA ch. 6). */
export const guided = {
  id: 'gaming-leaderboard',
  title: 'Design a Real-Time Gaming Leaderboard',
  category: 'data-analytics',
  difficulty: 'medium',
  tags: ['Redis sorted set', 'skip list', 'score-range sharding', 'scatter-gather', 'DynamoDB'],
  concepts: [
    'back-of-envelope',
    'sql-vs-nosql',
    'data-modeling',
    'cache-aside',
    'sharding',
    'rebalancing-routing',
    'hot-partitions',
    'secondary-indexes',
    'replication',
    'api-gateway',
    'indexing',
  ],
  refs: [
    { src: 'xu2', ch: 10 },
    { src: 'ddia', ch: 6, sec: 'Partitioning by Key Range' },
    { src: 'ddia', ch: 6, sec: 'Partitioning by Hash of Key' },
    { src: 'ddia', ch: 6, sec: 'Skewed Workloads and Relieving Hot Spots' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'A leaderboard for an online mobile game: it lists the leading players and shows each player where they stand (Xu’s scope).',
        'Scoring: a player earns 1 point per match won and has one running total; every player is on the board.',
        'Time segment: each month a new tournament starts, and with it a new leaderboard.',
        'Views: the top 10, a given user’s rank and, as a bonus, the four players above and below that user. Players with equal scores share a rank; breaking ties is a stretch goal.',
        'Scale: 5 M daily and 25 M monthly active users, each playing 10 matches a day on average.',
        'Real time: a score change must show on the board at once; a periodically batched board is not acceptable. Out of scope: the game itself, matchmaking, and friend or regional boards (Xu’s board is global).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Freshness: a win is reflected in the top 10 and in the player’s rank as soon as it is recorded (Xu).',
        'Predictable read latency: a rank lookup must stay fast with millions of players, which rules out sorting at query time.',
        'Integrity: only the server may change a score. A score posted by the client can be altered through a man-in-the-middle proxy, so the trust boundary is the game service.',
        'Durability: the board must survive the loss of its in-memory store, so every win is also recorded in a database from which the board can be rebuilt.',
        'Scalability, availability and reliability as usual; the design must also stretch to 100× the users (500 M DAU) without an API change (Xu’s deep dive).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Active users: 5 M DAU ÷ 10^5 s ≈ 50 users/s if play were spread evenly over the day. Xu rounds a day (86,400 s) up to 10^5 s; with 86,400 s the figure is ≈ 58/s. Evenings across time zones peak at an assumed 5×: 250 users/s.',
        'Score updates: 50 users/s × 10 matches ≈ 500 updates/s, 2,500/s at peak. Xu counts every match, but only wins score, so this is an upper bound (about half of it if matches are one-on-one).',
        'Top-10 reads: if each user opens the game once a day and loads the top 10 then, reads run at ~50/s (≈ 250/s at a 5× peak, our arithmetic), so score writes outnumber top-10 reads about 10 to 1.',
        'Board memory: in the worst case all 25 M monthly users have won once. A 24-character user ID plus a 2-byte score is 26 B, so 26 B × 25 M = 650 MB; doubled for skip-list and hash overhead, ≈ 1.3 GB fits on one Redis server, and 2,500 updates/s is well within one server’s capacity (Xu).',
        'Score width: at most 10 wins a day × 31 days = 310 points a month, far below the 65,535 a 16-bit integer holds (our check).',
        'Win history (our arithmetic): at the 500/s upper bound the point table gains ~50 M rows a day; at ~50 B per row (assumption) that is ~2.5 GB a day, ~75 GB a month in MySQL.',
      ],
    },
    {
      name: 'API',
      points: [
        'POST /v1/scores { user_id, points } → 200 OK if the score was updated, 400 Bad Request if not. It is an internal API that only game servers may call; the client never updates a score directly (Xu).',
        'GET /v1/scores → 200 { data: [{ user_id, user_name, rank, score }, …], total: 10 }: the top 10 players of the current month.',
        'GET /v1/scores/{user_id} → 200 { user_info: { user_id, score, rank } }: one player’s standing, such as user5 with 940 points at rank 6.',
        'Neighbors, the bonus view, can be a parameter on the rank call, such as ?around=4, served by one range query (our extension; Xu shows only the Redis command).',
        'Retries (general practice, not in the books): include the match ID in POST /v1/scores so a retried call cannot add the same win twice, and answer server-side failures with 5xx rather than Xu’s blanket 400, so the game service knows which calls to retry.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Two services (Xu): the game service runs matches, and the leaderboard service creates and serves the board.',
        'Write path: (1) the player’s app reports a win to the game service; (2) the game service checks that the win is valid and calls the leaderboard service; (3) the leaderboard service updates the score in the leaderboard store.',
        'Read path: (4) the app calls the leaderboard service directly for the top 10 and for the player’s own rank.',
        'Who sets the score: letting the client post it is insecure, because a player can put a proxy in the middle and change scores at will. In server-authoritative games such as online poker, the game server knows when a game ends and sets the score with no client call at all.',
        'A queue pays off only when other consumers need score events, such as analytics or push notifications to the other players of a turn-based or multiplayer game; then publish wins to Kafka. Nothing here requires that, so Xu calls the leaderboard service directly. Cost: the game service must retry while the leaderboard service is down (our note).',
      ],
      diagram: `Player app ─(1) win a game─► Game service (validates the win)
    │                              │ (2) POST /v1/scores {user_id, points}
    │                              ▼
    └─(4) top 10, own rank ───► Leaderboard service ──(3) insert win──┐
          GET /v1/scores           │ (3) ZINCRBY                      │
          GET /v1/scores/{id}      ▼                                  ▼
                       Redis: monthly sorted set        MySQL: user, point
                       + top-10 profile cache           (record of truth)`,
    },
    {
      name: 'Why a relational database does not scale',
      points: [
        'Schema: a table per monthly board, leaderboard(user_id varchar, score int); a real one would also carry a game_id and a timestamp (Xu).',
        'Writes are easy: INSERT (user_id, 1) on the user’s first win of the month, then UPDATE leaderboard SET score = score + 1 WHERE user_id = ? on each later win.',
        'Ranks are the problem: ORDER BY score DESC sorts every row just to find one player’s position, and duplicate scores mean a rank is not simply a row position. Over millions of constantly changing rows this takes tens of seconds, and the churn makes caching the result useless (Xu).',
        'An index on score with LIMIT 10 makes the top 10 cheap, but a user’s rank is still a COUNT(*) of everyone with a higher score, a nested query that walks every index entry above that user, millions for a mid-table player (our explanation of Xu’s “table scan”).',
        'Decision: a relational database can rank only as a batch job, which breaks the real-time requirement, so keep MySQL for profiles and win history and move ranking to an in-memory sorted structure.',
      ],
    },
    {
      name: 'Redis sorted sets',
      points: [
        'Redis is an in-memory key-value store, so reads and writes are fast, and its sorted set type fits a leaderboard: members are unique, scores may repeat, and members are kept in score order (Xu).',
        'Inside, a sorted set is two structures: a hash table from member to score, for direct score lookups, and a skip list that keeps members ordered by score.',
        'A skip list is a sorted linked list with layers of express links (level 1 skips every other node, level 2 every other level-1 node, and so on), so a search drops a level whenever it would overshoot, much like binary search. In Xu’s 5-level example a search takes 11 hops instead of 62; insert and search are O(log n).',
        'Commands: ZADD inserts or updates a member in O(log n); ZINCRBY adds to a member’s score, starting from 0 if it is new, in O(log n); ZRANGE and ZREVRANGE return a slice by position in O(log n + m) for m entries; ZRANK and ZREVRANK return a member’s position in O(log n).',
        'Why rank is cheap here and not in a B-tree index: each skip-list link stores how many nodes it jumps, so adding up those spans along the search path gives the position (Redis’s implementation, not in the books).',
      ],
    },
    {
      name: 'Data model and the monthly workflow',
      points: [
        'One sorted set per tournament month, such as leaderboard_feb_2021, with user IDs as members and points as scores. When the month ends a new set starts, and old ones move to historical storage (Xu).',
        'A win: ZINCRBY leaderboard_feb_2021 1 mary1934, which also creates the entry on the user’s first win. The top 10: ZREVRANGE leaderboard_feb_2021 0 9 WITHSCORES, highest first, with each total. A player’s position: ZREVRANK leaderboard_feb_2021 mary1934.',
        'Four above and below: ZREVRANGE from the player’s position − 4 to position + 4. Positions are 0-based, so add 1 for display: Xu’s example (rank 361 → ZREVRANGE 357 365) is right only if 361 is the 0-based position; for a displayed rank of 361 the range is 356–364.',
        'Ties: ZREVRANK gives equal scores different positions, but the requirement says they share a rank. The shared rank is 1 + the number of strictly higher scores, which ZCOUNT returns in O(log n); for a player on 940 points: ZCOUNT leaderboard_feb_2021 (940 +inf, where the “(” excludes 940 itself (general practice, not in the books).',
        'MySQL keeps two supporting tables (Xu): user (user_id, display name and the rest of the profile) and point (user_id, score, timestamp of each win). The point table serves play history and is what rebuilds Redis after a failure.',
        'Profiles: the sorted set holds only IDs and scores, so the top 10 needs names and images from MySQL. Those 10 users are read far more than anyone else, so cache their profiles in Redis, a small amount of data (Xu).',
      ],
    },
    {
      name: 'Deep dive: own servers or serverless',
      points: [
        'Own servers (Xu): a load balancer in front of web servers that read the monthly sorted set in Redis, profiles and points in MySQL, and the top-10 profile cache in Redis.',
        'Serverless on AWS (Xu): Amazon API Gateway defines the REST endpoints and invokes AWS Lambda functions: GET /v1/scores → LeaderboardFetchTop10, GET /v1/scores/{user_id} → LeaderboardFetchPlayerRank, POST /v1/scores → LeaderboardUpdateScore.',
        'Scoring a point: the function calls ZINCRBY in Redis and inserts the win into MySQL’s point table. Fetching the board: it calls ZREVRANGE, then fetches user details from MySQL.',
        'Lambda runs code only when invoked and scales with traffic, so there are no servers to provision or scale as DAU grows; Google Cloud Functions and Azure Functions are the equivalents. Xu recommends serverless when building the game from scratch.',
        'Decision: serverless functions over Redis and MySQL for a new game. Cost: lock-in to one provider, per-invocation pricing that can exceed servers at steady high load, cold-start latency, and connection churn from short-lived functions to Redis and MySQL (general practice, not in the books).',
      ],
    },
    {
      name: 'Deep dive: sharding by score range',
      points: [
        'At 500 M DAU, 100× the scale, the worst case grows to 650 MB × 100 = 65 GB and 2,500 × 100 = 250,000 updates/s, so the board must be sharded (Xu).',
        'Fixed partitions: split by score. If monthly scores run from 1 to 1,000, use 10 shards of 100 points each, [1, 100] up to [901, 1000], each its own sorted set, with the application choosing the shard.',
        'Routing writes: to find a user’s shard, read the user’s score from a secondary cache of user ID → score, which is faster than asking MySQL. When a win pushes a user past a boundary, remove the user from the old shard and add them to the new one.',
        'Reads: the top 10 comes from the highest non-empty shard. A rank is the user’s position in their own shard plus the member count of every higher shard; ZCARD returns a set’s size in O(1). Xu names INFO keyspace for this count, but that counts keys, not the members of a set.',
        'Hot spots: shards must hold similar numbers of players, or their ranges must be re-cut. At the start of each month every player is in the lowest range, the same trap as DDIA’s time-keyed range partitions, where every write lands in the current day’s partition (our observation).',
        'Decision (Xu): fixed score-range partitions. Cost: a score cache to route writes, a remove-and-add whenever a user crosses a boundary, and range re-cuts as scores spread during the month.',
      ],
      diagram: `score cache (user_id → score) picks the shard for each win
   │
   ▼
[1, 100] ─► [101, 200] ─► [201, 300] ─► … ─► [901, 1000]
                                                  │
                                                  ▼
                               top 10: ZREVRANGE 0 9 on this shard
rank = ZREVRANK in own shard + ZCARD of every higher shard
a win that crosses a boundary moves the user to the next shard`,
    },
    {
      name: 'Deep dive: hash partitions and node sizing',
      points: [
        'Hash partitions (Xu): Redis Cluster maps every key to one of 16,384 hash slots, slot = CRC16(key) % 16384, and each node owns a slot range, for example [0, 5500], [5501, 11000] and [11001, 16383]. Adding or removing a node moves slots, not every key. It suits scores that are clustered or clumped.',
        'What gets hashed: a whole sorted set lives in one slot, so a hash-partitioned board is S sorted sets, and each user goes to the one picked by a hash of the user ID (our clarification; Xu writes CRC16(key) without naming the key).',
        'Reads: the top 10 is a scatter-gather, each shard’s top 10 queried in parallel and merged by the application. Latency grows with k and follows the slowest shard, and a rank has no direct answer: summing ZCOUNT of higher scores over all shards works but touches every shard per query (our note).',
        'DDIA’s framing: hash partitioning spreads skewed keys evenly but gives up range queries, and ranking is a range query over scores; scatter/gather reads are prone to tail-latency amplification.',
        'Node sizing (Xu): a write-heavy Redis node needs about twice its data size in memory, because snapshots taken for recovery must absorb the writes that arrive while they run (copy-on-write during a forked snapshot, a Redis detail not in the books). Measure each setup with redis-benchmark, which simulates many clients and reports requests per second.',
        'Decision: hash partitions only when scores clump too much for ranges to stay balanced; otherwise fixed partitions, as Xu concludes. Cost: scatter-gather on every top-10 read and no cheap exact rank.',
      ],
      diagram: `Client ─► proxy: slot = CRC16(key) % 16384
             ├─► shard 1: slots 0–5500        (primary + 2 replicas)
             ├─► shard 2: slots 5501–11000    (primary + 2 replicas)
             └─► shard 3: slots 11001–16383   (primary + 2 replicas)
top 10: ZREVRANGE 0 9 on every shard ─► merge 30 entries in the app`,
    },
    {
      name: 'Deep dive: the NoSQL alternative',
      points: [
        'What the store needs (Xu): optimized for writes, and able to sort items within a partition by score. DynamoDB, Cassandra or MongoDB fit; Xu uses DynamoDB, a fully managed store, behind API Gateway and Lambda, replacing both Redis and MySQL.',
        'Starting point (a chess game): a table keyed by user_id with score, email, profile_pic and leaderboard_name, a denormalized view holding everything the board renders. Finding the top scores means scanning the whole table.',
        'A global secondary index stores chosen attributes under a different primary key. First attempt: partition key game_name#{year-month}, sort key score. DynamoDB places items by partition key, so the whole current month lands in one partition, which becomes hot.',
        'Write sharding: append a partition number, user_id % n, giving game_name#{year-month}#p{partition_number}. Pick n from write volume or DAU and benchmark it: more partitions mean less load on each but more partitions to read. DDIA describes the same trick for hot keys: split one key into many, and make reads combine them.',
        'Reads: the top 10 is a scatter-gather of each partition’s top 10. Exact ranks have no direct answer, but percentiles do: if shards have similar score distributions, a cron job caches score cut-offs (Xu: 10th percentile below 100, 90th below 6,500), and “top 10–20%” may mean more to a player than rank 1,200,001.',
        'Decision: DynamoDB with write sharding when a managed, write-scalable store matters more than exact ranks. Cost: no exact rank for most players, a merge on every top-10 read, and index updates that DynamoDB applies asynchronously, usually within a fraction of a second (DDIA), so a fresh win can briefly be missing from the board.',
      ],
    },
    {
      name: 'Deep dive: breaking ties',
      points: [
        'Requirement: equal scores share a rank by default; if time allows, Xu breaks ties in favor of whoever reached the score first.',
        'Xu’s approach: when incrementing a score, also record user ID → timestamp of the latest win in a Redis hash; on a tie, the older timestamp ranks higher, and the application orders tied members after the range query.',
        'Its limit: ZREVRANK still orders tied members by member name, Redis’s rule for equal scores, not by time, so an exact rank inside a large tie, common at low scores, means reading every tied member’s timestamp (our note).',
        'Alternative (general practice, not in the books): fold time into the score, such as points × 2^22 + (2^22 − 1 − seconds since the month began), so earlier achievers sort higher with no second lookup. A month has under 2^22 ≈ 4.2 M seconds, and the total stays far below 2^53, the exact-integer limit of Redis’s double scores.',
        'Decision: composite scores, so ZREVRANGE and ZREVRANK are tie-aware on their own. Cost: ZINCRBY by 1 no longer works; each win becomes a read-modify-write, run atomically in a Lua script, and the displayed points must be decoded from the score.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Primary failure: every Redis primary has a read replica; when the primary fails, the replica is promoted and a new replica is attached (Xu). Replication is asynchronous, so the last few increments can be lost; the point table can restore them (our note).',
        'Cold restart: Redis can reload from its on-disk persistence, but slowly for a large instance, so replicas, not disk, are the fast path back (Xu).',
        'Large-scale outage (Xu): a script walks the MySQL point table, which records every win with a timestamp, and calls ZINCRBY once per entry per user to recreate the board offline.',
        'Faster rebuild (our suggestion): sum the point table per user with one GROUP BY and write each total with one ZADD, 25 M commands for a month instead of up to ~1.5 B ZINCRBY calls at the 50 M-wins-a-day upper bound.',
        'Dual writes: the service or function that updates Redis and MySQL can fail between the two. Write the point row first, keyed by match ID so retries are idempotent, then update Redis, and let a periodic check compare Redis scores with point-table sums (general practice, not in the books).',
        'Leaderboard service down: the game service retries with backoff; with the optional Kafka queue in between, wins would simply wait in the queue (our note).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Xu does not cover monitoring for this design; the signals below are general practice, not in the books.',
        'Freshness: time from a match’s end to the win showing in GET /v1/scores/{user_id}. The board is promised in real time, so alert on seconds of delay, not minutes.',
        'Write path: POST /v1/scores rate against the 2,500/s peak, errors split into 4xx and 5xx, retries, and duplicate match IDs rejected.',
        'Redis: memory used against the 2× headroom that snapshots need, operations per second per node against the redis-benchmark ceiling, replication lag and failovers.',
        'Shards and consistency: players per score-range shard (re-cut the ranges when one shard holds far more than its share) and drift between Redis scores and point-table totals.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: the game service posts wins server-side; one Redis sorted set per month (ZINCRBY, ZREVRANGE, ZREVRANK); MySQL user and point tables as the record of truth; a replica per Redis primary; cached profiles for the top 10; serverless functions for a new game; score-range shards at 500 M DAU; composite scores for ties.',
        'Tradeoffs accepted: the board lives in memory and is rebuilt from MySQL after a large failure; score-range shards need moves and re-cuts; the NoSQL design trades exact ranks for percentiles.',
        'Next steps: friend and regional boards (not in Xu), archiving past months to cheaper storage, and anti-cheat checks in the game service before a win is posted.',
      ],
    },
  ],
  summary:
    'For 5 M DAU and 25 M MAU playing 10 matches a day, score updates run at ~500/s (2,500/s at peak) and top-10 reads at ~50/s. A relational ORDER BY cannot rank millions of changing rows in real time, so each month’s board is a Redis sorted set (a hash table plus a skip list): ZINCRBY records a win, ZREVRANGE 0 9 returns the top 10 and ZREVRANK a rank, all O(log n). The worst case, 26 B × 25 M = 650 MB (~1.3 GB with overhead), fits one Redis server with a read replica. Only the game service posts scores, since clients could forge them; MySQL keeps profiles and a point table of every win, which can rebuild Redis, and the top 10’s profiles are cached. At 500 M DAU (65 GB, 250,000 updates/s) the board is sharded by score range, so the top 10 comes from the highest shard and a rank is the local rank plus the sizes of higher shards; hash partitions or DynamoDB would need scatter-gather and give percentiles, not exact ranks.',
};

export const practice = {
  prompt:
    'Design a real-time leaderboard for a mobile game with 5 million daily and 25 million monthly active users. Players earn a point per win and play about 10 matches a day; every month starts a new tournament; the game shows the top 10 and each player’s own rank, updated in real time, and should later scale to 500 million DAU.',
  stages: [
    {
      q: 'What do you clarify before designing the leaderboard?',
      sample:
        'How scores are earned (one point per win), whether every player is ranked (yes), and the time segment: a new leaderboard every month. Which views are needed: the top 10, a user’s own rank and, as a bonus, the four players above and below. The scale: 5 million DAU, 25 million MAU and about 10 matches per player per day. Updates must appear in real time rather than in batches, and tied scores share a rank unless we add a tie-breaker.',
      keywords: [
        ['point', 'score'],
        ['monthly', 'month'],
        ['top 10', 'top ten'],
        ['rank', 'ranking'],
        ['real time', 'realtime'],
        ['tie', 'tied'],
      ],
    },
    {
      q: 'Estimate the score-update and leaderboard-read rates and the memory one monthly leaderboard needs.',
      sample:
        '5 million DAU spread over Xu’s 10^5-second day is about 50 users per second; at 10 matches each that is 500 score updates per second, or 2,500 at a 5× peak. Loading the top 10 once a day per user is about 50 reads per second. In the worst case all 25 million monthly users have an entry of a 24-character ID plus a 2-byte score, 26 bytes, so about 650 MB, or 1.3 GB with sorted-set overhead, which fits on one Redis server.',
      keywords: [
        ['500', 'per second'],
        ['2,500', 'peak'],
        ['26 bytes', '26 b'],
        ['650 mb', 'megabyte'],
        ['redis', 'one server'],
      ],
    },
    {
      q: 'Which APIs and data structures do you use, and which commands serve each request?',
      sample:
        'POST /v1/scores is internal and called only by game servers with user_id and points; GET /v1/scores returns the top 10 and GET /v1/scores/{user_id} returns one user’s rank. Each month gets its own Redis sorted set, a hash table plus a skip list: a win is ZINCRBY by 1, the top 10 is ZREVRANGE 0 9 WITHSCORES, a rank is ZREVRANK, and the neighbors view is ZREVRANGE from the position minus 4 to plus 4, all logarithmic. MySQL keeps the user table and a point table of every win, the record of truth.',
      keywords: [
        ['post /v1/scores', 'post'],
        ['sorted set', 'zset'],
        ['zincrby', 'zadd'],
        'zrevrange',
        'zrevrank',
        ['mysql', 'point table'],
      ],
    },
    {
      q: 'Walk through the high-level design. Why does the game service, not the client, post scores, and do you need a message queue?',
      sample:
        'The player’s app reports a win to the game service, which validates it and calls the leaderboard service; that service runs ZINCRBY on the month’s sorted set and records the win in MySQL, and the app reads the top 10 and its own rank from the leaderboard service. A client that set its own score could be tampered with through a man-in-the-middle proxy, so scores are set server-side. A queue such as Kafka only pays off if other consumers, like analytics or push notifications, need score events; here they do not, so the game service calls the leaderboard service directly.',
      keywords: [
        ['game service', 'server side'],
        'leaderboard service',
        ['man in the middle', 'tamper', 'cheat'],
        ['kafka', 'message queue', 'queue'],
        ['analytics', 'notification'],
        ['zincrby', 'sorted set'],
      ],
    },
    {
      q: 'At 500 million DAU one Redis node is not enough. How do you shard the leaderboard, and how do you get the top 10 and a user’s rank?',
      sample:
        'At 100× the scale the worst case is 65 GB and 250,000 updates per second, so we shard. With fixed partitions each shard is a sorted set for a score range, from 1–100 up to 901–1,000: the top 10 comes from the highest shard, and a rank is the local rank plus the sizes of all higher shards, but a user moves shards as the score grows and the ranges must be re-cut to stay even. With hash partitions in Redis Cluster, users spread over 16,384 slots by CRC16, but the top 10 needs a scatter-gather across every shard and there is no direct rank, so I prefer fixed partitions.',
      keywords: [
        ['fixed partition', 'score range', 'range'],
        ['hash partition', 'redis cluster', 'hash slot'],
        ['scatter gather', 'scatter'],
        ['local rank', 'higher shards'],
        ['65 gb', '250,000'],
        ['16,384', 'crc16'],
      ],
    },
    {
      q: 'What happens when Redis fails, and how would a NoSQL design such as DynamoDB change the tradeoffs?',
      sample:
        'Each Redis primary has a read replica that is promoted when the primary fails, because restarting a large instance from disk is slow. If the whole cluster is lost, a script replays the MySQL point table, which records every win with a timestamp, through ZINCRBY to rebuild the board. In DynamoDB, a global secondary index keyed by game and month with score as the sort key would put the whole month in one hot partition, so write sharding appends user_id modulo n to the key. Reads then scatter-gather the top 10 from every shard, and exact ranks give way to percentiles.',
      keywords: [
        ['replica', 'failover', 'promoted'],
        ['mysql', 'point table'],
        ['rebuild', 'replay', 'replays'],
        ['global secondary index', 'gsi'],
        ['write sharding', 'hot partition'],
        ['percentile', 'percentiles'],
      ],
    },
  ],
  summary:
    'I would let only the game service post wins, through an internal POST /v1/scores, and keep each month’s board in a Redis sorted set: ZINCRBY for a win, ZREVRANGE 0 9 for the top 10 and ZREVRANK for a rank, all O(log n) thanks to the skip list, where a relational ORDER BY would take seconds. At 5 M DAU that is ~500 updates/s, 2,500 at peak, and at most 650 MB of entries, so one Redis server with a read replica is enough. MySQL keeps profiles and a point table of every win, which can rebuild Redis, and the top 10’s profiles are cached. At 500 M DAU I would shard by score range: the top 10 comes from one shard, and a rank is the local rank plus the sizes of the higher shards.',
};
