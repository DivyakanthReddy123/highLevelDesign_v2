/** Design a news feed system (Xu Vol. 1 ch. 11, Acing ch. 16, DDIA ch. 1 'Describing Load'). */
export const guided = {
  id: 'news-feed',
  title: 'Design a News Feed System',
  category: 'web-social',
  difficulty: 'hard',
  tags: ['fan-out', 'feed cache', 'celebrities', 'hydration', 'CDN'],
  concepts: [
    'back-of-envelope',
    'read-write-paths',
    'fanout',
    'materialized-views',
    'hot-partitions',
    'consistent-hashing',
    'caching-layers',
    'message-queues',
    'cdn',
    'sharding',
  ],
  refs: [
    { src: 'xu1', ch: 11 },
    { src: 'ddia', ch: 1, sec: 'Describing Load' },
    { src: 'acing', ch: 16, sec: '16.3' },
    { src: 'acing', ch: 16, sec: '16.4' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Clients: a mobile app and a web app (Xu’s scope).',
        'Core features: a user publishes a post and sees friends’ posts on the news feed page; posts can include images and videos as well as text.',
        'Order: reverse chronological, to keep it simple. Ranking, for example by topic scores or putting close friends first, is a later extension.',
        'Scale: 10 M daily active users, each with up to 5,000 friends.',
        'Facebook’s news feed, Instagram’s feed and Twitter’s timeline are the same problem. On Twitter, following is one-way, so one account can have tens of millions of followers (DDIA cites over 30 M), the case that breaks naive designs.',
        'Out of scope: ranking models, ads and search. Likes and replies appear only as actions and counters on posts.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Fast reads: the feed is the home page. Target a p99 of about 1 s for feed loads (the read target Acing sets for its news feed), with most loads far faster from cache.',
        'Freshness within seconds: a new post should reach friends’ feeds quickly; Twitter aims for 5 s (DDIA). Eventual consistency is fine, since a friend seeing a post a few seconds late is harmless.',
        'Read-heavy and skewed: feed loads far outnumber posts, and a few users have huge audiences, so the design must survive hot keys.',
        'Availability: publishing must stay up (Acing requires high availability for writes); if reads degrade, the client can show the feed it cached earlier.',
        'Privacy: honor each user’s settings, such as muting a friend or sharing a post only with selected friends (Xu).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Feed reads (assume 10 loads per DAU per day, the per-user rate Acing uses): 10 M × 10 = 100 M a day ÷ 86,400 s ≈ 1,160/s, ~3 K/s at an assumed 2.5× peak.',
        'Posts (assume one in five DAU posts once a day): 2 M a day ≈ 23/s, ~60/s at peak.',
        'Fan-out (assume 200 friends on average; the cap is 5,000): 2 M posts × 200 = 400 M feed-cache inserts a day ≈ 4.6 K/s, ~12 K/s at peak. Fan-out multiplies every post by its audience: one post from a user with 5,000 friends is 5,000 inserts.',
        'DDIA’s Twitter numbers (November 2012) for scale: 4.6 K tweets/s on average and over 12 K/s at peak, against 300 K home-timeline reads/s. At 75 followers per user on average, fan-out turned the tweets into 345 K timeline writes/s.',
        'Feed cache (assume 500 entries kept per user): 10 M users × 500 × 16 B (a 64-bit post ID plus a user ID) = 80 GB, a small in-memory cluster.',
        'Posts (assume ~1 KB of text and metadata): 2 M × 1 KB = 2 GB a day, ~0.7 TB a year. Images and videos dominate storage and go to object storage behind a CDN.',
      ],
    },
    {
      name: 'API',
      points: [
        'Publish (Xu): POST /v1/me/feed with content (the post text) and auth_token. Add mediaIds from an earlier upload and an optional audience for selective sharing; respond 201 { postId }.',
        'Retrieve (Xu): GET /v1/me/feed with auth_token returns the fully hydrated feed as JSON. Add a page size and a cursor (the last post ID seen); Acing serves 10 items per request.',
        'Media: POST /v1/media uploads an image or video first and returns { mediaId, url }; the post stores only references, and clients download the bytes from the CDN. Acing makes media upload synchronous and hashes each file, so a repeated upload returns 304 instead of transferring again.',
        'Social graph: POST and DELETE /v1/friends/{userId} add and remove friends, and PUT /v1/me/settings mutes a friend; both change who later fan-outs reach.',
        'Web servers authenticate every call by auth_token and rate-limit how many posts a user can make in a period, to keep out spam and abusive content (Xu).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'post(post_id, user_id, content, media_urls, audience, created_at), written by the post service to the database and the post cache. Use time-sortable 64-bit IDs (Xu ch. 7), so post IDs alone order a feed.',
        'user(user_id, name, profile_picture_url, …) plus settings such as muted friends and sharing lists, read through the user cache.',
        'Friendships live in a graph database, which suits friend relationships and friend recommendations (Xu).',
        'News feed cache: per user, a capped, newest-first list of <post_id, user_id> pairs. Only IDs are stored, never full post or user objects, so memory stays small (Xu). Key: the feed owner’s user_id.',
        'Actions and counters: whether a user liked or replied to a post, and like, reply, follower and following counts.',
        'Stores: posts and users in databases sharded by post_id and user_id behind their caches, the feed in an in-memory store such as Redis partitioned by user_id, media in object storage behind a CDN.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Two flows (Xu): feed publishing stores a post and spreads it to friends’ feeds; news feed building reads a user’s feed.',
        'Publish: load balancer → web servers (authentication, rate limiting) → post service, which persists the post in the database and post cache; the fanout service pushes it into friends’ news feed caches; the notification service tells friends there is new content.',
        'Read: load balancer → web servers → news feed service, which reads post IDs from the news feed cache, hydrates them and returns JSON.',
        'The two flows meet only in the news feed cache: publishing writes to it and reading reads from it, which is why reads stay cheap.',
        'Web servers keep no state, and fan-out runs behind a message queue, so publishing returns before thousands of feed writes finish.',
      ],
      diagram: `Publish
Client ─POST /v1/me/feed─► LB ─► Web servers (auth, rate limit)
                                   ├─► Post service ─► Post DB + post cache
                                   ├─► Fanout service ─► News feed cache
                                   └─► Notification service ─► friends
Read
Client ─GET /v1/me/feed─► LB ─► Web servers ─► News feed service
                                   ┌───────────────────┘
                                   ├─ post IDs ◄─ News feed cache
                                   ├─ hydrate ◄─ user cache + post cache
                                   └─ JSON ─► client; media via CDN`,
    },
    {
      name: 'Deep dive: fan-out on write vs fan-out on read',
      points: [
        'Fan-out on write (push): the feed is precomputed when a post is published, so each friend’s cached feed gets it at once. Reads are fast and feeds update in real time, but a user with many friends makes publishing slow (Xu calls this the hotkey problem), and precomputing feeds for inactive users wastes work.',
        'Fan-out on read (pull): the feed is built when the user opens it, by fetching the recent posts of everyone they follow and merging them by time. Nothing is wasted on inactive users and there is no hotkey on write, but every read is slow.',
        'Twitter’s numbers decide the default: posts at 4.6 K/s against reads at 300 K/s, about 65× fewer writes, so Twitter moved from pull to push and does the work once per post instead of on every read (DDIA).',
        'Push has a ceiling: 75 followers on average already meant 345 K writes/s, and an account with over 30 M followers turns one tweet into 30 M writes against a 5 s delivery goal.',
        'Decision (Xu and Twitter): hybrid. Push for most users; for celebrities and other accounts with very many followers, skip fan-out and let followers pull those posts at read time, merged into the precomputed feed.',
        'Cost: two code paths, a read-time merge for every user who follows a celebrity, and a follower threshold to tune. DDIA names the key load parameter: the distribution of followers per user, weighted by how often each user posts.',
      ],
    },
    {
      name: 'Deep dive: the fanout service',
      points: [
        'Step 1 (Xu): fetch the poster’s friend IDs from the graph database.',
        'Step 2: fetch the friends’ info from the user cache and filter by settings, so a friend who muted the poster, or one outside the post’s audience, gets nothing.',
        'Step 3: put the friend list and the new post ID on a message queue; publishing returns without waiting for thousands of feed writes.',
        'Steps 4–5: fanout workers consume the queue and append <post_id, user_id> to each friend’s news feed cache. Each list is capped at a configurable length because few users scroll through thousands of posts, so cache misses stay rare.',
        'Split large fan-outs into batches of friends (e.g., 1,000 per message; assumption) so one 5,000-friend post spreads across workers, and spread feed keys with consistent hashing so hot users do not pile onto one shard (Xu).',
        'Decision: asynchronous fan-out through a queue into capped ID lists. Cost: feeds lag publishing by the queue delay; a crash mid-fan-out is retried, so appends must be idempotent; and posts older than the cap come from the database.',
      ],
      diagram: `Post service ─new post_id─► Fanout service
                              │ 1 friend IDs ◄─── Graph DB
                              │ 2 friend info ◄── User cache
                              │   (drop friends who muted the poster)
                              ▼ 3 (post_id, batch of friend IDs)
                         Message queue
                              │ 4 consume
                              ▼
                         Fanout workers
                              │ 5 append <post_id, user_id>, trim to cap
                              ▼
                         News feed cache (one capped list per user)`,
    },
    {
      name: 'Deep dive: feed retrieval and hydration',
      points: [
        'Steps (Xu): the load balancer sends GET /v1/me/feed to a web server, which calls the news feed service; it reads the user’s list of post IDs from the news feed cache.',
        'Hydrate: a feed entry needs the username, profile picture, post text and images, so the service fetches user and post objects from the user and post caches in batched lookups and assembles the full feed.',
        'Merge pulled posts: for each celebrity the user follows, fetch their recent post IDs (cached, because millions read the same list) and merge them by time with the precomputed list.',
        'Return the fully hydrated feed as JSON. Images and videos are referenced by URL and served from a CDN, so media never passes through the feed servers.',
        'Page with a cursor (the last post ID seen) rather than an offset, so new posts arriving at the top do not shift the pages a user is scrolling (beyond Xu).',
        'Decision: precomputed ID lists, hydrated from caches at read time. Cost: several cache lookups per load, and an evicted or cold feed must be rebuilt by pulling friends’ recent posts. In exchange, an edited post or a new profile picture shows up everywhere without rewriting a single feed.',
      ],
    },
    {
      name: 'Deep dive: the cache tier',
      points: [
        'Xu splits the cache into five layers, because each kind of data has its own access pattern.',
        'News feed: the per-user lists of post IDs. Content: every post’s data, with popular posts in a hot cache.',
        'Social graph: who is friends with whom, read on every fan-out and every pull.',
        'Action: whether a user liked, replied to or otherwise acted on a post, so the client renders the right state.',
        'Counters: like, reply, follower and following counts, which change far more often than posts do.',
        'Decision: separate layers, each sized and evicted for its own pattern. Cost: five sets of invalidation rules. A deleted post must vanish from the content cache, and counters that lose updates drift, so reconcile them against the database periodically (beyond Xu).',
      ],
    },
    {
      name: 'Deep dive: prepared feeds and moderation',
      points: [
        'Acing designs a topic-based news app (100 K DAU making 10 requests a day, 1 M items a day, p99 reads of 1 s), and two of its ideas carry over: preparing feeds in advance and moderating content.',
        'Prepared feeds trade storage for latency: keep {user ID → post IDs} and {post ID → post}. For 1 B users with up to 100,000 candidate post IDs at 8 B each, the first map is 800 TB; holding ~20 M users per data center makes it 16 TB, and capping each user at ~125 IDs makes it 1 TB (Acing says “a few dozen”). That is Xu’s configurable cap seen from the storage side.',
        'Acing shards the {user ID, post ID} table by hashed user ID so heavy users spread out, copies the small {post ID, post} table to every node for local joins, and routes hashed-ID ranges to clusters through ZooKeeper, resizing ranges when one runs hot.',
        'Moderation in layers (Acing): the client and the ingest path run cheap per-post checks (sanitize input, reject blocked users, enforce field lengths, catch banned words, flag borderline posts for manual review); batch jobs run checks that need other data, such as finding duplicates; one moderation service owns all the rules.',
        'Fixing what slipped through: feed responses can carry REPLACE or DELETE events for post IDs a client already holds, so a removed post disappears even from devices that cached it.',
        'Decision: size the feed cap from this storage math, and moderate before fan-out wherever the checks are cheap. Cost: moderation adds latency to publishing, flagged posts wait for a human, and some bad posts still need retracting after delivery.',
      ],
    },
    {
      name: 'Scaling the database and other bottlenecks',
      points: [
        'Xu’s checklist: vertical vs horizontal scaling, SQL vs NoSQL, leader-follower replication with read replicas, consistency models and sharding.',
        'Posts: shard by post_id; most reads hit the post cache and replicas absorb misses. Users and settings: shard by user_id.',
        'Feed cache: partition by user_id; at ~80 GB it fits a small Redis cluster. Replicate it so losing a node does not empty a slice of feeds.',
        'Keep the web tier stateless, cache as much as possible, decouple components with message queues and run in multiple data centers (Xu).',
        'At 10× (100 M DAU): fan-out grows to ~46 K inserts/s on average. Add fanout workers and queue partitions first, lower the celebrity threshold so fewer posts are pushed, and keep precomputed feeds only for recently active users, which removes the waste on inactive accounts.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Fanout worker crash: the queue redelivers the message, and appends skip a post ID already in the list, so the retry is idempotent and nobody sees a post twice.',
        'Feed cache node lost: rebuild the affected feeds on demand by pulling friends’ recent posts, the fan-out-on-read path, and repopulate the cache. Reads get slower, not broken.',
        'Graph database or user cache slow: fan-out falls behind and feeds go stale, but publishing still succeeds because the post is already stored; alert on fan-out lag.',
        'Notification service down: friends miss the “new post” alert but still find the post in their feeds; notifications are best-effort here.',
        'Region down: serve from another data center (Xu’s multi-data-center point), and let clients show the feed they cached until fresh data arrives (Acing).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'QPS during peak hours and latency while users refresh their feed (Xu’s examples), tracked as p99 against the target.',
        'Fan-out lag: the time from publishing until the last friend’s feed holds the post, plus queue depth; spikes point at accounts near the celebrity threshold.',
        'Hit ratios of the news feed cache and the content cache, and the rate of feeds rebuilt after misses.',
        'Moderation (Acing): unusual traffic from one source, the share of posts failing validation, user reports of abuse or errors, and the time from upload until a post is servable.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a post service and a fanout service on the write path and a news feed service on the read path; hybrid fan-out, pushing for most users and pulling for celebrities; capped ID lists in the news feed cache; hydration from five cache layers; media through a CDN.',
        'Tradeoffs accepted: write amplification and memory in exchange for fast reads, feeds a few seconds stale, two code paths for push and pull, and a cap beyond which older posts come from the database.',
        'Next steps: ranking instead of pure reverse chronological order, moderation and review tooling, and replicating feeds across regions.',
      ],
    },
  ],
  summary:
    'A news feed has two flows. Publishing goes through web servers that authenticate and rate-limit, a post service that stores the post in a database and cache, and a fanout service that fetches friend IDs from a graph database, filters them by settings and queues the post ID for workers that append <post_id, user_id> to each friend’s capped list in the news feed cache. Reading takes post IDs from that cache, hydrates them from the user and post caches, and serves media from a CDN. Push makes reads cheap, and DDIA’s Twitter numbers show why it pays (4.6 K posts/s against 300 K timeline reads/s), but 75 followers on average made it 345 K writes/s, and a 30 M-follower account turns one post into 30 M writes. So the design is hybrid: push for most users, pull and merge at read time for celebrities. At 10 M DAU that is ~1,200 feed reads/s and, with assumed posting rates, ~4.6 K feed inserts/s and ~80 GB of feed cache.',
};

export const practice = {
  prompt:
    'Design a news feed like Facebook’s for 10 million daily active users on web and mobile. Users publish posts with text, images and video, have up to 5,000 friends, and see friends’ posts in reverse chronological order.',
  stages: [
    {
      q: 'What do you clarify before designing the news feed?',
      sample:
        'Whether it is a mobile app, a web app or both (both); the core features, publishing a post and seeing friends’ posts; the feed order, reverse chronological to start; how many friends a user can have (5,000); the traffic, 10 million DAU; and whether posts include images and videos (yes).',
      keywords: [
        ['mobile', 'web'],
        ['publish', 'post'],
        ['reverse chronological', 'chronological'],
        ['5,000', 'friends'],
        ['10 million', 'dau'],
        ['image', 'video', 'media'],
      ],
    },
    {
      q: 'Estimate feed reads, posts and fan-out writes, and the memory for the feed cache.',
      sample:
        'With 10 feed loads per DAU, 10 million users make 100 million reads a day, about 1,160 per second and 3 K at peak. If 2 million posts a day each reach 200 friends on average, fan-out is 400 million feed-cache inserts a day, about 4.6 K per second, so every post is amplified 200 times. Keeping 500 entries of 16 bytes per user takes 10 million × 500 × 16 B = 80 GB.',
      keywords: [['per second', '/s'], 'peak', ['fan out', 'fanout', 'amplified'], ['80 gb', 'gb', 'memory'], ['200 friends', 'friends']],
    },
    {
      q: 'Define the publish and retrieve APIs and say what each store holds.',
      sample:
        'POST /v1/me/feed with the content and an auth token publishes a post; GET /v1/me/feed with the auth token returns the hydrated feed, paged with a cursor. Posts go to a database and the post cache, friendships to a graph database, and each user’s feed is a capped list of post IDs in the news feed cache. Media lives in object storage behind a CDN.',
      keywords: [['post', 'publish'], ['get', 'retrieve'], ['auth token', 'auth'], ['graph database', 'graph'], ['post ids', 'ids'], 'cdn'],
    },
    {
      q: 'Walk through publishing a post and loading the feed.',
      sample:
        'Publishing goes through the load balancer to web servers that authenticate and rate-limit, then to the post service, which saves the post in the database and cache, and to the fanout service, which pushes the post ID into friends’ feed caches; the notification service alerts friends. Loading the feed goes to the news feed service, which reads post IDs from the news feed cache, hydrates them with user and post objects from their caches and returns JSON, with media served from the CDN.',
      keywords: [
        ['load balancer', 'web server'],
        'post service',
        ['fanout service', 'fan out'],
        'notification',
        ['news feed service', 'news feed cache'],
        ['hydrate', 'hydrated'],
      ],
    },
    {
      q: 'Fan-out on write or fan-out on read? Use numbers to justify the choice, and handle celebrities.',
      sample:
        'Fan-out on write precomputes feeds, so reads are fast, but a user with many friends makes publishing slow and inactive users waste work; fan-out on read wastes nothing but makes every read slow. Twitter’s 2012 numbers settle the default: 4.6 K tweets per second against 300 K timeline reads per second, so pushing at write time wins, even though 75 followers on average made it 345 K cache writes per second. Celebrities with tens of millions of followers are excluded from push, and their posts are pulled and merged at read time: a hybrid.',
      keywords: [
        ['fan out on write', 'push'],
        ['fan out on read', 'pull'],
        ['300 k', '345 k', '4.6 k'],
        ['celebrity', 'celebrities'],
        'hybrid',
        ['inactive', 'hotkey', 'hot key'],
      ],
    },
    {
      q: 'What fails in this design, and what do users see?',
      sample:
        'If a fanout worker crashes, the queue redelivers the message, and appends are idempotent, so no post appears twice. If a feed cache node is lost, feeds are rebuilt on demand by pulling friends’ recent posts, so reads slow down but still work. If the graph database or user cache is slow, fan-out lags and feeds go stale for a while, but posting still succeeds. A failed notification only means friends are not alerted; the post is still in their feeds.',
      keywords: [['redeliver', 'retry'], 'idempotent', ['rebuilt', 'rebuild', 'pull'], ['stale', 'lag'], 'notification'],
    },
  ],
  summary:
    'I would split the system into a publishing flow and a reading flow that meet in a news feed cache. Publishing authenticates and rate-limits at the web servers, stores the post in a database and cache, and hands it to a fanout service that reads friend IDs from a graph database, drops friends who muted the poster, and queues the post ID for workers that append it to each friend’s capped ID list. Reading takes the IDs from the cache, hydrates users and posts from their caches and serves media from a CDN. Push suits a read-heavy feed (Twitter had 300 K timeline reads/s against 4.6 K posts/s), but celebrities would cost millions of writes per post, so their posts are pulled at read time: a hybrid. At 10 M DAU that is ~1,200 reads/s and an ~80 GB feed cache, and I would watch fan-out lag and feed latency.',
};
