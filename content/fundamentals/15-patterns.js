/** Module 15 — Design Patterns & Data Structures. Fan-out, derived views, search and geospatial indexes, typeahead tries, sketches and media pipelines. */
export default {
  id: 'patterns',
  title: 'Design Patterns & Data Structures',
  summary: 'Recurring building blocks of large systems: fan-out, derived views, search and geo indexes, sketches and media pipelines.',
  cards: [
    {
      id: 'fanout',
      title: 'Fan-out on write vs fan-out on read',
      difficulty: 'medium',
      meaning:
        'Fan-out is delivering one item to many recipients. Fan-out on write (the push model) copies a new post’s ID into every follower’s precomputed feed when it is published, so reading a feed is one cache lookup. Fan-out on read (the pull model) stores the post once and assembles each feed on request by fetching and merging recent posts from everyone the reader follows.',
      why: 'Feeds are read far more often than posts are written: DDIA’s Twitter figures from November 2012 are 4.6 K tweets/s on average (over 12 K/s at peak) against 300 K home-timeline reads/s. Merging timelines at read time could not keep up, so Twitter precomputed them; but an average of 75 followers turns 4.6 K tweets/s into 345 K timeline writes/s, and an account with over 30 million followers turns one tweet into over 30 million writes. Neither model alone serves both ordinary users and celebrities.',
      when: 'News feeds and timelines (Twitter, Instagram, Facebook), activity streams, notification inboxes, group messaging, and any one-to-many delivery with a skewed follower distribution. That distribution, weighted by how often each user posts, is the load parameter that decides the design (DDIA).',
      example:
        'Xu’s news feed (10 M DAU, up to 5,000 friends): the post service stores a post; the fanout service fetches friend IDs from the graph database, drops friends who muted the author, and queues the friend list with the post ID; fanout workers append <post_id, user_id> to each friend’s feed cache, capped to recent entries. A feed read fetches post IDs from that cache and hydrates users and posts from their caches. Accounts with huge followings skip the push, and their followers pull those posts on demand.',
      types: [
        'Fan-out on write (push): a precomputed feed per user',
        'Fan-out on read (pull): merge followees’ posts on request',
        'Hybrid: push for most, pull for celebrities',
        'Feeds prepared in advance (Acing)',
        'ID-only feed caches hydrated at read time',
      ],
      tradeoffs:
        'Push makes reads one lookup but multiplies writes by the follower count, delays delivery for authors with huge followings (Twitter aims to deliver within 5 seconds) and wastes work and memory on inactive users’ feeds. Pull keeps each post to one write but turns every feed read into many queries plus a merge, so reads are slow. The hybrid needs two code paths, a threshold for who counts as a celebrity and a read-time merge for their followers.',
      phrase:
        'I’d push post IDs into capped follower feeds through a queue for normal accounts and pull celebrity posts at read time, so one post never triggers millions of writes.',
      hook: 'Push for most, pull for celebrities.',
      tldr: 'Precompute feeds at write time for ordinary authors, merge celebrity posts at read time, and decide by the follower distribution, not the average.',
      details: [
        'DDIA’s Twitter numbers (November 2012): posting averages 4.6 K requests/s with peaks over 12 K/s, home-timeline reads run at 300 K/s, and a tweet reaches about 75 followers on average, so pushing turns 4.6 K tweets/s into about 345 K timeline-cache writes/s. Some accounts have over 30 million followers, so one of their tweets means over 30 million writes, while Twitter tries to deliver tweets within 5 seconds. Twitter’s answer is the hybrid: most tweets are fanned out when posted, while celebrities’ tweets are fetched and merged when a follower reads.',
        'Xu’s comparison: push generates feeds in real time and makes fetching fast, but for a user with many friends, fetching the friend list and writing every feed is slow (Xu calls it the hotkey problem), and precomputing feeds for users who rarely log in wastes resources. Pull avoids both because nothing is computed until someone reads, at the cost of slow feed loads. Xu pushes for the majority, lets followers pull celebrity content on demand, and uses consistent hashing to spread hot keys.',
        'Fanout pipeline (Xu): fetch friend IDs from a graph database, read friend data from the user cache to drop muted friends and respect selective sharing, put the friend list and post ID on a message queue, and let fanout workers append <post_id, user_id> pairs to the feed cache. Only IDs are stored, with a configurable cap per user, because few users scroll back through thousands of posts. The read path hydrates names, avatars and post bodies from the user and post caches, and media comes from a CDN.',
        'Feeds prepared in advance (Acing 16.3): in Acing’s topic-based feed, each request needs one Redis query per (tag, hour) pair, so Acing trades storage for latency with two maps, {user ID → post IDs} and {post ID → post}. The post map is about 1 GB (100 tags × 1,000 items of 10,000 characters), but 1 B users × up to 100,000 post IDs × 8 bytes is up to 800 TB. Acing’s ways out: partition users by region (about 20 M users and 16 TB per data center), keep only a few dozen IDs per user (about 1 TB, short of the 1,000-item requirement), shard the user map in SQL by hashed user ID, or prepare only the first page and serve scrolling from Redis.',
        'The same tradeoff appears wherever one event reaches many: Xu’s chat design notes that one presence change in a 100,000-member group would create 100,000 events, so status is fetched when a user opens the group instead. DDIA later recasts the home timeline as a cache that moves work from the read path to the write path, with the boundary drawn differently for celebrities than for ordinary users.',
      ],
      quiz: {
        q: 'A social app pushes every post into each follower’s feed cache. A singer with 40 million followers posts, and feed updates for all users fall minutes behind while fanout workers grind through her post. Which change fixes this without slowing feed reads for most users?',
        choices: [
          'Move every user to fan-out on read so that no post is ever pushed',
          'Add fanout workers until a 40-million-write post finishes in seconds',
          'Pull posts from accounts above a follower threshold at read time',
          'Store full post objects in feeds so each write skips hydration later',
        ],
        answer: 2,
        why: 'The problem is write amplification from one author: 40 million feed writes for one post, competing with everyone else’s fan-out. Excluding accounts above a follower threshold from the push and merging their recent posts when a follower reads, as Twitter and Xu do, removes the spike while ordinary feeds stay precomputed. Pull for everyone makes every feed read slow, more workers pay for the same 40 million writes on each of her posts, and full objects make each of those writes larger.',
      },
      refs: [
        { src: 'xu1', ch: 11, sec: 'Fanout service' },
        { src: 'ddia', ch: 1, sec: 'Describing Load' },
        { src: 'acing', ch: 16, sec: '16.3' },
        { src: 'ddia', ch: 12, sec: 'Observing Derived State' },
      ],
    },
    {
      id: 'materialized-views',
      title: 'Derived data and materialized views',
      difficulty: 'medium',
      meaning:
        'Derived data is any dataset computed from a system of record: caches, search indexes, denormalized tables, aggregates, feeds and machine-learning features. A materialized view is derived data stored as an actual copy of a query’s results and updated when the source changes, so reads fetch precomputed answers (DDIA). The source of truth stays elsewhere, and a derived copy can be thrown away and rebuilt from it.',
      why: 'Many fast systems are fast because they serve precomputed results. DDIA describes caches, indexes and materialized views as moving work from the read path, done when someone asks, to the write path, done when data arrives. Without them, popular queries recompute the same joins and aggregates on every request; with them but without discipline, copies drift from the source with no way to repair them.',
      when: 'A query runs far more often than the writes that change its answer: feeds and timelines, leaderboards, dashboards and per-store totals, counts shown on every post, CQRS read models, and data another store answers better (full-text search, analytics). Also when several consumers need the same data in different shapes.',
      example:
        'A store keeps orders in PostgreSQL as the system of record. Change data capture streams each committed order, in commit order, to consumers that maintain an Elasticsearch product index, a per-store daily sales table for dashboards and a Redis leaderboard of best sellers. When the ranking logic changes, a second leaderboard is built by replaying all orders, users are moved to it a few percent at a time, and the old view is dropped.',
      types: [
        'Materialized view (stored query result)',
        'Data cube of pre-aggregated dimensions',
        'Cache of common queries',
        'Search and secondary indexes',
        'Precomputed feeds and leaderboards',
        'CQRS read model built from events',
      ],
      tradeoffs:
        'Every view adds write-path work and storage, and asynchronous maintenance means lag: derived systems do not give read-your-writes by default, so users may not see their own change for a while (DDIA). Precomputed aggregates answer only the questions they were built for: a cube of sales by date and product cannot say what share came from items over $100. Each view needs an owner, a rebuild path, lag monitoring and capacity for backfills.',
      phrase:
        'I’d keep one system of record and feed every read model from its change stream in commit order, never dual writes, so any view can be rebuilt by replaying the source.',
      hook: 'One source of truth, many rebuildable views.',
      tldr: 'Precompute answers into views derived from one system of record, update them from its ordered change stream, and keep every view rebuildable.',
      details: [
        'Write path vs read path (DDIA ch. 12): the write path is the work done eagerly when data arrives, the read path the work done only when someone asks, and a derived dataset is where they meet. A full-text index splits the work between them; no index pushes it all onto reads (scan every document); precomputing results for every possible query is impossible; caching results for the most common queries is a materialized view that must change when new documents match. Caches, indexes and materialized views all shift that boundary toward the write path.',
        'Virtual vs materialized (DDIA ch. 3): a virtual view is a stored query the database expands at read time; a materialized view is a copy of the results written to disk that must be updated when the underlying data changes, which makes writes more expensive. That is why materialized views are common in read-heavy data warehouses and rare in OLTP databases. A data cube is the special case of aggregates over a grid of dimensions (date × product × store), so total sales per store yesterday is a lookup rather than a scan of millions of rows; warehouses keep raw data too, for questions the cube’s dimensions cannot answer.',
        'One ordered source (DDIA): write to the system of record first, capture its changes, and apply them to each derived system in the same order, so every view is entirely derived from the source. Dual writes from the application are the trap: two clients updating item X can reach the database in one order and the search index in the other, leaving them permanently inconsistent with no error raised. Updates driven by an ordered log can be made deterministic and idempotent, so a crashed consumer resumes safely.',
        'Rebuild and evolve (DDIA): a derived view can be recomputed from the source data or the event log, so a bug in a view is fixed by correcting the code and reprocessing. To restructure one, maintain the old and new schemas side by side as two views of the same data, move a small share of users to the new view, grow that share gradually and drop the old view; every step is reversible. Batch processing suits reprocessing history, and stream processing suits applying new changes with low delay.',
        'Lag and visibility: derived systems are usually updated asynchronously, so unlike a transaction they do not guarantee that users read their own writes (DDIA). Measure each view’s lag, alert when it grows, and where a user must see their own change, read it from the source (common practice). Acing’s top-sellers dashboard shows the usual split: a streaming pipeline serves approximate recent counts, and a batch pipeline later produces the exact figures.',
      ],
      quiz: {
        q: 'An application writes each product update to PostgreSQL and then, from the same request handler, to Elasticsearch. After a busy sale, a few products show different prices in search than on their product pages, and nothing was logged as an error. What is the likely cause and fix?',
        choices: [
          'Racing dual writes; update the index only from PostgreSQL’s change stream',
          'Elasticsearch dropped writes under load; add replicas to the search cluster',
          'Replica lag on product pages; serve every product page from the primary',
          'The index refreshes too slowly; cut its refresh interval to 1 millisecond',
        ],
        answer: 0,
        why: 'With dual writes, two concurrent updates to one product can reach PostgreSQL in one order and Elasticsearch in the other, so each store keeps a different final value and nothing errors: DDIA’s classic race. Capturing changes from the database and applying them to the index in commit order makes the index fully derived from the source. More replicas or a faster refresh do not fix the ordering, and serving pages from the primary changes the page, not the stale index.',
      },
      refs: [
        { src: 'ddia', ch: 12, sec: 'Observing Derived State' },
        { src: 'ddia', ch: 3, sec: 'Aggregation: Data Cubes and Materialized Views' },
        { src: 'ddia', ch: 12, sec: 'Combining Specialized Tools by Deriving Data' },
        { src: 'ddia', ch: 12, sec: 'Batch and Stream Processing' },
      ],
    },
    {
      id: 'search-indexing',
      title: 'Search indexes and inverted indexes',
      difficulty: 'medium',
      meaning:
        'A full-text search index is an inverted index: a mapping from each term to its postings list, the IDs of the documents containing it, built by tokenizing and normalizing text when documents are indexed. A query goes through the same analysis, its terms’ postings are looked up and combined with AND or OR, and the matches are ranked by relevance. Engines such as Elasticsearch and Solr, built on Lucene, keep this index as a derived copy of data whose source of truth is a database.',
      why: 'A SQL query such as LIKE “%term%” scans every row and offers none of what users expect from search: weighting and boosting of results, fuzzy matching of typos, tokenization or stemming (Acing). An inverted index turns a keyword lookup into reading a few postings lists, and a search engine scales it to petabytes.',
      when: 'Search bars over products, posts, documents, messages, logs or listings; queries by arbitrary keywords rather than by key; typo tolerance; relevance-ranked results. For video or images, index the accompanying text metadata (Acing). Not for lookups by ID or exact filters that a database index already serves.',
      example:
        'A marketplace keeps 50 M listings in PostgreSQL. Each change is captured and sent to Elasticsearch through the Bulk API; the analyzer lowercases “Vintage Leather Boots” into the terms vintage, leather and boots and adds the listing ID to each term’s postings. A search for “lether boots” with fuzziness AUTO matches leather within one edit, combines the postings and returns hits sorted by relevance, and the app loads current prices for the top 20 IDs from PostgreSQL.',
      types: [
        'Inverted index: term → postings list',
        'Analysis: tokenizing, lowercasing, stemming',
        'Fuzzy matching by edit distance',
        'Relevance ranking (TF-IDF, BM25)',
        'Batch rebuild vs incremental indexing',
        'Document-partitioned shards (scatter/gather)',
      ],
      tradeoffs:
        'The index is a second copy of the data: more storage, an ingestion pipeline to operate, and results that lag the database. Changing the mapping means building a new index and switching to it, because Acing notes reindexing in place is expensive. Shards are partitioned by document, so every query fans out to all shards and waits for the slowest (DDIA). And a search engine lacks transactions, keys and constraints, which makes it a poor system of record.',
      phrase:
        'I’d keep listings in PostgreSQL as the source of truth and feed an Elasticsearch inverted index through change data capture, rebuild into a new index when the mapping changes, and monitor indexing lag.',
      hook: 'Terms point to documents; truth lives elsewhere.',
      tldr: 'Tokenize documents into an inverted index of term → postings, rank matches by relevance, and keep the index a rebuildable copy of the database.',
      details: [
        'Inverted index (DDIA ch. 3 and 10): the key is a term and the value is the postings list of IDs of every document containing it. Lucene, the engine under Elasticsearch and Solr, keeps its term dictionary in SSTable-like sorted files merged in the background, much like an LSM-tree. A multi-word query looks up each term and combines the lists with Boolean logic, AND for all the words and OR for synonyms (DDIA ch. 12); real indexes also store the extra data needed to rank results, correct misspellings and resolve synonyms.',
        'Analysis and fuzziness: text is tokenized into terms, lowercased and stemmed at index time, and queries go through the same steps; Acing lists tokenization, stemming, fuzzy search, boosting and weights as what LIKE queries lack. To tolerate typos, Lucene finds words within an edit distance, where 1 means one letter added, removed or replaced; its in-memory index over the term dictionary is a finite state automaton over characters, similar to a trie, which becomes a Levenshtein automaton for that search (DDIA). Ranking functions such as TF-IDF and BM25 (standard information retrieval, not covered in the books) weigh a term’s frequency in a document against how common it is overall.',
        'Ingestion (Acing 2.6): create the index by ingesting every searchable document, then keep it current with periodic or event-triggered index and delete requests through the Bulk API. To change the mapping, create a new index and drop the old one, since reindexing is expensive. Batch is the other route (DDIA ch. 10): Google first built its search index with 5 to 10 MapReduce jobs, and periodically rebuilding immutable index files and swapping them in is easy to reason about, though wasteful when few documents changed.',
        'Not the system of record: Acing has seen services use Elasticsearch as their only store, but it usually complements a relational database because it is schemaless, has no primary or foreign keys and no ACID transactions; DDIA adds that search indexes are generally not suitable as a durable system of record. Feed the index from the database by change data capture in commit order, not by dual writes, and expect search results to trail the source.',
        'Partitioning and cost: Elasticsearch and SolrCloud use document-partitioned (local) indexes, so each shard indexes its own documents and a query goes to every shard and is merged, which is prone to tail-latency amplification (DDIA ch. 6). Every searchable field must be copied into the engine’s document store, raising storage (Acing), so index only what is searched or displayed. Small datasets need less: Acing suggests a client-side library such as match-sorter for up to a few GB of text.',
      ],
      quiz: {
        q: 'Product search runs SELECT … WHERE LOWER(title) LIKE “%term%” on a 30 M-row table. Searches take seconds, typos return nothing, and results come back in no useful order. Which change addresses all three problems?',
        choices: [
          'Add a B-tree index on LOWER(title) so that the LIKE query can use it',
          'Feed an inverted index from the database and query it with fuzzy matching',
          'Cache every search term’s results in Redis with a 24-hour expiry',
          'Shard the products table so that each LIKE query scans fewer rows',
        ],
        answer: 1,
        why: 'An inverted index answers a term by reading its postings instead of scanning 30 M titles, matches misspellings within an edit distance, and ranks hits by relevance, none of which LIKE can do (Acing). A B-tree cannot serve a pattern with a leading wildcard and adds no fuzziness or ranking, a cache only speeds up repeated queries, and sharding splits the same full scan across more machines.',
      },
      refs: [
        { src: 'acing', ch: 2, sec: '2.6' },
        { src: 'ddia', ch: 3, sec: 'Other Indexing Structures' },
        { src: 'ddia', ch: 12, sec: 'Combining Specialized Tools by Deriving Data' },
        { src: 'ddia', ch: 6, sec: 'Partitioning Secondary Indexes by Document' },
      ],
    },
    {
      id: 'trie-typeahead',
      title: 'Tries for typeahead',
      difficulty: 'medium',
      meaning:
        'A trie (prefix tree) stores strings character by character: the root is the empty string, each node is a prefix, and each child extends it by one character. For typeahead, every node also stores its top k completions by popularity, so the suggestions for a prefix are read from a single node instead of being searched for in its whole subtree.',
      why: 'Suggestions must appear while the user types: Xu cites Facebook’s 100 ms budget, beyond which the UI stutters, and every keystroke is a request, about 23 K QPS for 10 M daily users (46 K at peak; Xu rounds these to 24 K and 48 K). A relational query that matches a prefix and sorts by frequency on every keystroke becomes the bottleneck; a trie with cached top-k answers each prefix in roughly constant time.',
      when: 'Search-box autocomplete, “top k most searched queries” questions, completion of names, addresses or products, and any prefix lookup ranked by popularity where suggestions may be hours to a week old. Not for matching inside a string or correcting typos, which need a search index.',
      example:
        'Xu’s design: 10 M DAU × 10 searches × 20 characters ÷ 86,400 s ≈ 23 K requests/s (Xu rounds to 24 K). Search logs are aggregated weekly into (query, frequency) rows; workers build a trie in which every node caches its top 5 queries, such as be → [best: 35, bet: 29, bee: 20, be: 15, beer: 10], store it in a trie database and load a snapshot into a distributed trie cache. Typing “be” costs one node lookup, and browsers cache each answer for an hour.',
      types: [
        'Basic trie: walk to the prefix, then search its subtree',
        'Top k cached at every node',
        'Weighted trie built by a batch pipeline (Acing)',
        'Trie stored as prefix → node in a key-value store',
        'Shards by leading characters with a shard map',
        'Client-side trie for small vocabularies',
      ],
      tradeoffs:
        'Caching the top k at every node spends a lot of memory for speed, and a change in one query’s count must update every ancestor up to the root, so tries are rebuilt in batches (weekly in Xu, daily in Acing) and suggestions go stale; trending queries need a separate streaming path. Sharding by first letter is skewed, since far more words start with c than with x, so shards need a map built from past traffic. Offensive suggestions need a filtering layer of their own.',
      phrase:
        'I’d build a trie weekly from aggregated query logs, cache the top five completions at every node, cap prefix length, serve it from an in-memory trie cache behind browser caching, and filter banned suggestions.',
      hook: 'Every prefix already knows its top five.',
      tldr: 'Precompute the top k completions at every trie node in a periodic batch job, cap prefix length, and serve from memory with browser caching.',
      details: [
        'Why cache the top k (Xu): without it, a lookup finds the prefix node (O(p) for prefix length p), walks the subtree to collect valid queries (O(c) for c descendants) and sorts them (O(c log c)), far too slow for short prefixes with huge subtrees. Capping prefix length at a small number such as 50 makes finding the node O(1), and storing the top k (5 in Xu’s design) at every node makes returning them O(1), paid for in memory.',
        'Data gathering (Xu): updating the trie on every query would slow the query service and change little, so append-only analytics logs feed aggregators that sum frequencies per query per week; workers rebuild the trie from those aggregates and store it in a trie database, either as a serialized snapshot in a document store or as prefix → node data in a key-value store, and a distributed trie cache keeps a weekly snapshot in memory. Updating one node in place forces updates to all its ancestors, because they cache the same top queries.',
        'Acing’s weighted trie: a daily DAG of independent tasks (Airflow) fetches search logs, splits strings into words, filters inappropriate words, counts words (with MapReduce, or a count-min sketch if approximation is acceptable), filters for appropriate words while recording popular unknown ones for staff review, and generates the trie. The result is a few MB, small enough to replicate to every backend host, which fetch it daily from object storage with jitter, or to serve from a CDN or download to the client.',
        'Storage and sampling (Acing 11.8–11.9): 1 B users × 10 searches × 20 characters is 200 GB of search strings a day and 73 TB a year. Sampling (for example about 10% of searches) and rollups (one day of raw data, four weeks rolled up by week, eleven months by month, keeping only the most frequent strings) cut both storage and pipeline time, and Xu similarly logs only 1 in N requests. Acing keeps the logging service’s retention to 14–30 days, about 2.8–6 TB.',
        'Serving and scaling (Xu): API servers read from the trie cache and refill it on a miss, and browsers cache suggestions (Google answers with Cache-Control: private, max-age=3600). Shard by the first character, then by more characters (aa–ag, ah–an…) beyond 26 shards; because far more queries start with c than with x, a shard map manager assigns ranges from historical traffic, for example s alone on one shard and u to z on another. A filter layer in front of the cache hides harmful suggestions at once while they are deleted from the data before the next build.',
      ],
      quiz: {
        q: 'An autocomplete trie stores frequencies only at the nodes of complete queries. For the prefix “s”, the service walks millions of nodes and sorts them on every keystroke, and p99 latency is 900 ms. Which change brings each lookup close to constant time?',
        choices: [
          'Add API servers so that each one handles fewer prefix lookups per second',
          'Rebuild the trie hourly instead of weekly so that its counts stay fresh',
          'Move the queries into a SQL table with an index on the query column',
          'Cache each node’s top five completions and cap the prefix length',
        ],
        answer: 3,
        why: 'The cost is per lookup: walking and sorting a huge subtree for every short prefix. Storing the top k completions at each node and capping the prefix length turn each request into finding one node and returning its cached list, Xu’s O(1) design, paid for with memory and batch rebuilds. More servers add throughput without shortening a single 900 ms lookup, rebuilding more often changes freshness rather than speed, and a SQL prefix query still sorts every match on each keystroke.',
      },
      refs: [
        { src: 'xu1', ch: 13, sec: 'Trie data structure' },
        { src: 'xu1', ch: 13, sec: 'Data gathering service' },
        { src: 'acing', ch: 11, sec: '11.6' },
        { src: 'acing', ch: 11, sec: '11.9' },
      ],
    },
    {
      id: 'geospatial-indexing',
      title: 'Geohash, quadtrees and S2',
      difficulty: 'hard',
      meaning:
        'A geospatial index maps two-dimensional locations to cells, so “what is near this point?” reads a few cells instead of the whole table. Geohash encodes latitude and longitude into a base32 string whose length sets the cell size; a quadtree recursively splits the map into four quadrants until each holds at most a set number of places; Google S2 maps the sphere onto a Hilbert curve, so nearby points usually get nearby one-dimensional cell IDs.',
      why: 'An ordinary database index speeds up one dimension at a time: filtering by a latitude range and a longitude range separately returns two huge sets, whole bands around the globe, that must then be intersected (Xu, DDIA). An evenly divided grid fixes the dimensions but not density: downtown New York packs many businesses into one cell while ocean and desert cells stay empty. Geospatial indexes give small, searchable, density-aware areas.',
      when: 'Proximity search (restaurants within 1 km, as on Yelp), drivers and ride matching, nearby friends, delivery zones, map tiles, geofencing, and any query by distance or region. In an interview Xu suggests geohash or a quadtree, since S2 is harder to explain clearly.',
      example:
        'Xu’s proximity service (200 M businesses, about 5,000 searches/s): a user asks for restaurants within 500 m. The location-based service picks geohash length 6 for that radius, computes the user’s cell and its 8 neighbors, fetches the business IDs for all 9 cells from Redis in parallel, loads the business objects, computes exact distances, ranks them and returns the list. Caching IDs at three precisions (lengths 4, 5 and 6) takes about 8 bytes × 200 M × 3 ≈ 5 GB.',
      types: [
        'Evenly divided grid (breaks on uneven density)',
        'Geohash: base32 prefixes, fixed cell sizes',
        'Quadtree: in memory, splits cells over 100 places',
        'Google S2: Hilbert curve, flexible cells, geofencing',
        'R-tree, or a space-filling curve in a B-tree (DDIA)',
      ],
      tradeoffs:
        'Geohash is simple and easy to update (insert or delete one (geohash, business_id) row), but its cells have a fixed size per precision whatever the density, and cell boundaries force neighbor searches. A quadtree adapts to density and supports k-nearest queries, but it lives in memory, takes minutes to build at startup and is harder to update concurrently. S2 is the most flexible and the hardest to explain. Every option returns candidates that still need exact distance filtering.',
      phrase:
        'I’d index businesses by geohash, choose the length from the radius, query the user’s cell plus its eight neighbors, then compute exact distances and rank; for density-adaptive cells I’d consider a quadtree.',
      hook: 'Cell, eight neighbors, exact distance.',
      tldr: 'Turn locations into cells, read the target cell and its neighbors, then filter by exact distance: geohash for simplicity, quadtree for density, S2 for regions.',
      details: [
        'Geohash (Xu Vol. 2): divide the world at the prime meridian and the equator into four quadrants, keep halving each cell, alternating longitude and latitude bits, and encode the bits in base32 (Google’s headquarters is 9q9hvu at length 6). Of the 12 precisions, lengths 4 to 6 matter for proximity: length 4 is a 39.1 km × 19.5 km cell, 5 is 4.9 km × 4.9 km and 6 is 1.2 km × 609.4 m. Xu’s radius table picks the shortest geohash whose cells cover the search circle: 0.5 km → length 6, 1 and 2 km → 5, 5 and 20 km → 4.',
        'Boundary issues (Xu): a longer shared prefix means closer cells, but the reverse fails. La Roche-Chalais (u000) and Pomerol (ezzz) are only 30 km apart on either side of the prime meridian yet share no prefix, and two points a few meters apart can sit in different cells. A query on one cell therefore misses results; query the cell and its 8 neighbors, whose geohashes can be computed in constant time. If too few results come back, drop the last character to widen the cell and repeat.',
        'Quadtree (Xu Vol. 2): starting from the whole world, split any node holding more than 100 businesses into four children, so dense cities get small cells and sparse areas large ones (Yext’s Denver map). Each server builds it in memory at startup: about 2 M leaves of 832 bytes (corner coordinates plus up to 100 IDs) and 0.67 M internal nodes of 64 bytes, roughly 1.71 GB for 200 M businesses, built in a few minutes. A server cannot serve while building, so roll out new builds a few servers at a time; in-place updates take O(log n) but need locking.',
        'Google S2 (Xu Vol. 2): also in memory, it maps the sphere to a 1D index along a Hilbert curve, a space-filling curve that keeps neighboring points close in the 1D index, so a 2D search becomes a much cheaper 1D one. It covers arbitrary areas with cells of varying levels, which suits geofencing, a virtual perimeter such as a school zone or a radius around a point; Google Maps and Tinder use it. Geohash is used by Bing Maps, Redis, MongoDB and Lyft, quadtrees by Yext, and Elasticsearch supports both. DDIA names the other routes: a space-filling curve stored in an ordinary B-tree, or an R-tree as in PostGIS.',
        'Storing and scaling (Xu): keep one row per (geohash, business_id) under a compound key, so adding or removing a business touches one row with no locking, rather than a JSON array of IDs per geohash. The whole index is small (the quadtree is about 1.71 GB and a geohash table similar), so scale reads with replicas instead of sharding. Cache by geohash, not by raw coordinates, which jitter between GPS readings; Xu’s business changes take effect the next day through a nightly cache refresh.',
      ],
      quiz: {
        q: 'A proximity search answers “within 500 m” by returning businesses whose geohash equals the user’s 6-character cell. Users standing near a cell edge often miss restaurants across the street. What is the fix?',
        choices: [
          'Use 7-character geohashes so that cells are smaller and edges matter less',
          'Switch to a quadtree, because its leaf cells have no shared boundaries',
          'Also query the eight neighboring cells, then filter by exact distance',
          'Match a shorter common prefix such as 9q8zn so nearby cells are included',
        ],
        answer: 2,
        why: 'A point near an edge has close neighbors in adjacent cells, and close cells need not share a prefix: La Roche-Chalais and Pomerol are 30 km apart with no common prefix. Querying the cell plus its 8 neighbors, computable in constant time, and then filtering by exact distance catches them (Xu). Smaller cells put even more points near an edge, quadtree leaves have edges too, and a shorter prefix covers a far larger area while still missing neighbors that fall under a different prefix.',
      },
      refs: [
        { src: 'xu2', ch: 1, sec: 'Option 3: Geohash' },
        { src: 'xu2', ch: 1, sec: 'Option 4: Quadtree' },
        { src: 'xu2', ch: 1, sec: 'Option 5: Google S2' },
        { src: 'ddia', ch: 3, sec: 'Other Indexing Structures' },
      ],
    },
    {
      id: 'probabilistic-data-structures',
      title: 'Count-min sketch and HyperLogLog',
      difficulty: 'hard',
      meaning:
        'Probabilistic data structures answer counting questions approximately, in a small fixed amount of memory. A count-min sketch estimates how often each item occurs (frequencies, heavy hitters); HyperLogLog estimates how many distinct items a stream contains (COUNT DISTINCT); a Bloom filter answers whether an item may belong to a set. Each accepts a bounded error in exchange for memory that does not grow with the data.',
      why: 'Exact answers need memory proportional to the number of distinct keys: Acing’s streaming top-sellers pipeline would need a hash table of about 1 M product counts on every host, and an exact distinct count must remember every ID seen. DDIA notes that stream analytics use probabilistic algorithms because they need far less memory than exact ones, as an optimization rather than an inherent property of streaming.',
      when: 'Heavy hitters and top-k over streams (best-selling products, trending searches, most-clicked ads), approximate word counts for autocomplete (Acing), unique visitors or distinct IDs per day, and dashboards where a small error is acceptable. Not for billing, payments, quotas or anything audited, where counts must be exact.',
      example:
        'Acing’s count-min sketch is a table 5 rows deep, one hash function per row, and a few thousand counters wide. Each arriving item increments one counter per row. After the stream A C B C C, the five cells that C maps to read 3, 3, 3, 3 and 5, because in the fifth row C shares a cell with A and B; the estimate is the minimum, 3, which here is exact. A small heap beside the sketch tracks the current leaders, and memory stays fixed however many products exist.',
      types: [
        'Count-min sketch: frequency estimates',
        'Heap of size k for heavy hitters',
        'HyperLogLog: distinct-count estimates',
        'Bloom filter: probable set membership',
        'Sampling as the simpler approximation',
        'Lambda split: approximate now, exact later',
      ],
      tradeoffs:
        'Answers are approximate: a count-min sketch overestimates an item by whatever collides with it in its least-collided row, so rare items can look more frequent than they are, and HyperLogLog’s distinct counts carry a small standard error. Neither can list the items it has seen, and a sketch must be sized before data arrives. Error bounds hold only with high probability, so these structures suit analytics and ranking, while anything billed or audited still needs exact counting, often in a slower batch path.',
      phrase:
        'For a live top-10 I’d count with a count-min sketch plus a small heap and HyperLogLog for unique users, and keep an exact batch pipeline for billing and the final numbers.',
      hook: 'Trade exactness for fixed memory.',
      tldr: 'Use a count-min sketch with a heap for frequent items and HyperLogLog for distinct counts when bounded error is acceptable; count exactly where money or audits depend on it.',
      details: [
        'Count-min sketch (Acing 17.7.1): a 2D array whose height is the number of hash functions (for example 5) and whose width is a few thousand counters; each hash function maps an item to one column of its own row, and each arrival increments those cells. Collisions only ever add, so every row holds the true count or more, and the minimum across rows is the least-polluted estimate; the sketch never underestimates. The standard sizing result (Cormode and Muthukrishnan, not in Acing) keeps the error within ε times the total count with probability 1 − δ, using a width of about e/ε and a depth of about ln(1/δ).',
        'Heavy hitters with a heap (Acing 17.6): count in a hash table and keep the top K in a heap, one per time bucket (hour, day, week, month), storing each heap and resetting the counts when its period ends. The count-min sketch replaces the hash table with a fixed-size array, while a heap of size K still tracks the leaders. Acing aggregates by (product ID, hour), so each event counts toward the correct hour, day, week and month windows.',
        'Merging top-k lists: per-host heaps cannot simply be merged. In Acing’s example, host 1 counts {A: 7, B: 6, C: 5} and host 2 counts {A: 2, B: 4, C: 5}; with K = 2 their heaps hold {A: 7, B: 6} and {B: 4, C: 5}, which merge to B: 10 and A: 7, leaving out C, whose true total of 10 ties B while A’s is 9. Merging works only when each key’s whole count lives on one node, as in Xu’s ad-click design, which routes every ad_id to one aggregate node before reducing each node’s top 3 to the global top 3.',
        'HyperLogLog (named by Acing for Presto’s COUNT DISTINCT estimate and by DDIA for cardinality estimation in stream analytics; mechanism and figures from the standard algorithm and Redis documentation): each item is hashed, the first bits choose one of many registers, and each register keeps the longest run of leading zeros it has seen; long runs are exponentially rare, so a harmonic mean across registers estimates the count. Redis’s version uses at most 12 KB per key with a standard error of 0.81%, and two sketches merge by taking the larger value per register, so daily uniques combine into weekly ones.',
        'When approximation is acceptable (Acing 3.6, 17.1): accuracy is a requirement to negotiate. A top-sellers dashboard can show approximate counts for the last few hours and exact ones afterward, the Lambda architecture’s split between a fast approximate stream path and a slower exact batch path, and Acing’s autocomplete pipeline may count words with a count-min sketch. Billing, payments, inventory and quotas need exact counts. Bloom filters, the set-membership structure of this family, have their own card.',
      ],
      quiz: {
        q: 'A streaming pipeline estimates each product’s hourly sales with a count-min sketch and drives a live top-10 dashboard. Finance now wants the same pipeline to compute sellers’ hourly payouts. What should the team do?',
        choices: [
          'Compute payouts with exact counts and keep the sketch for the dashboard',
          'Pay from the sketch’s estimates, since a count-min sketch never undercounts',
          'Widen the sketch to millions of counters so that collisions stop happening',
          'Subtract the expected collision error from each estimate to make it exact',
        ],
        answer: 0,
        why: 'A count-min sketch overestimates by an amount that depends on which other products collide, so paying from it would overpay sellers by unpredictable sums; payouts need exact counts, for example a batch aggregation over the raw sales events, while the sketch keeps the dashboard cheap. Never undercounting is not the same as being right, a wider sketch makes collisions rarer but never impossible, and the collision error for a particular product is unknown, so it cannot be subtracted.',
      },
      refs: [
        { src: 'acing', ch: 17, sec: '17.7' },
        { src: 'acing', ch: 17, sec: '17.6' },
        { src: 'ddia', ch: 11, sec: 'Uses of Stream Processing' },
        { src: 'acing', ch: 3, sec: '3.6' },
      ],
    },
    {
      id: 'media-pipeline',
      title: 'Media upload and processing pipeline',
      difficulty: 'medium',
      meaning:
        'The path a photo or video takes from a user’s device to viewers: the client uploads the bytes directly to object storage (a pre-signed URL, often in resumable chunks), a completion event queues processing jobs, workers produce derived files (transcoded renditions, thumbnails, watermarks), a status field tracks each item from pending to ready, and a CDN serves the results.',
      why: 'Media is large and its processing slow and CPU-heavy: Xu’s YouTube estimate has 500 K uploads a day averaging 300 MB, 150 TB of new video daily, and an hour of HD video recorded at 60 fps can take a few hundred GB before encoding. Carrying those bytes through API servers or transcoding inside the upload request ties servers up for minutes and fails users on every network hiccup; an asynchronous pipeline accepts the upload quickly and does the heavy work in scalable, retryable stages.',
      when: 'Video platforms, photo sharing (Flickr, Instagram), file storage and sync (Google Drive), attachments in chat or email, and any feature that turns user uploads into derived files such as previews, renditions or scanned copies.',
      example:
        'In Xu’s YouTube design, the client gets a pre-signed URL and uploads a 300 MB video to original storage in GOP-aligned chunks, so a failed chunk is resent alone, while a parallel request stores the video’s metadata. Transcoding servers fetch the original and run its DAG (renditions at several resolutions and bitrates, a thumbnail, a watermark); outputs go to transcoded storage and the CDN, and a completion event lets the completion handler update the metadata database and cache before the user is told the video is ready.',
      types: [
        'Direct upload with pre-signed URLs (multipart, resumable)',
        'Event-triggered processing through queues',
        'Transcoding DAG: preprocessor, scheduler, resource manager, workers',
        'Thumbnails on the client, the server, or both',
        'Status tracking: pending, uploaded, processing, ready, failed',
        'CDN delivery and cleanup of abandoned uploads',
      ],
      tradeoffs:
        'Asynchronous processing means an upload is not viewable at once, so the product needs a processing state and a notification. The pipeline adds queues, temporary storage, retries and cleanup jobs, and every rendition multiplies storage and CDN cost, which is why Xu encodes less popular short videos on demand. Moving thumbnail or chunking work onto clients saves server CPU but brings device-specific bugs and slow client releases, and the server still needs a fallback (Acing).',
      phrase:
        'I’d upload in resumable chunks straight to object storage via pre-signed URLs, run a queue-driven transcoding DAG on completion, track status from pending to ready, and serve renditions from the CDN.',
      hook: 'Accept the bytes fast, process them later.',
      tldr: 'Upload straight to object storage, process through a queue-driven DAG of retryable tasks, track status explicitly, serve from the CDN and clean up what never finished.',
      details: [
        'Upload (Xu, Acing): the client fetches a pre-signed URL and uploads directly to object storage, so API servers never carry the bytes. Xu splits videos into GOP-aligned chunks, groups of frames that play on their own and last a few seconds, for parallel and resumable uploads (the server splits for old clients that cannot), and uses CDN edges as upload centers near users. Metadata is saved in parallel with status pending and flipped to uploaded by the storage’s completion callback, as in Xu’s Google Drive flow; Acing’s client first hashes the file and asks whether it was already uploaded, so a retry after a lost response does not upload twice.',
        'Transcoding DAG (Xu Vol. 1 ch. 14): the preprocessor splits the video by GOP, generates the DAG from configuration files and caches GOPs and metadata in temporary storage so failed tasks can retry; the DAG scheduler splits the DAG into stages (video, audio and metadata first, then video encoding, thumbnail and audio encoding) and queues the tasks; the resource manager’s task scheduler takes the highest-priority task from the task queue, picks the best worker from the worker queue and tracks the pair in a running queue; task workers run encodings, thumbnails, watermarks and inspection; temporary storage is freed when the video is done.',
        'Thumbnails (Acing ch. 12): generating them on demand from 10 MB originals would mean processing over 100 MB per grid of thumbnails within a 1 s p99, so generate and store them right after upload, at a few KB each. Client-side generation saves backend CPU (a 100 px thumbnail is about 40 KB) but must be built for every client type, fails on slow or crowded devices and cannot use CI/CD; server-side generation runs in one codebase. Acing’s compromise: server-side for everyone first, then client-side with the server as fallback, routing clients whose version codes have known bugs to the server.',
        'Asynchronous stages and failures: Acing chains the upload, the CDN copy and thumbnail generation as a choreography saga over Kafka topics, confirms the upload to the user only after the thumbnail event is produced, and keeps the thumbnail service from writing to the CDN to limit who can; the topic also keeps uploads from overloading the generators. Xu retries recoverable errors, such as a segment that fails to transcode, a few times, retries a dead worker’s task on another worker, and stops all of a video’s tasks with an error code when it is malformed.',
        'Delivery, cost and cleanup: renditions go to transcoded storage and the CDN, and the completion handler updates the metadata database and cache before the client hears the video is ready (Xu). Xu cuts CDN cost by serving only popular videos from the CDN, encoding less popular short videos on demand and keeping regional videos in their region. Abandoned uploads leave orphaned parts: Acing’s CDN tracks completed chunks in a metadata service and runs a periodic job that deletes the chunks of uploads never finished, and its photo pipeline deletes staging copies once the CDN holds the files.',
      ],
      quiz: {
        q: 'A video app accepts uploads through its API servers, which save each file and then transcode it before responding. Uploads of 1 GB files time out, and API servers run out of memory at peak. Which redesign fixes both problems?',
        choices: [
          'Give API servers more memory and raise the request timeout to 30 minutes',
          'Upload directly to object storage and transcode asynchronously from a queue',
          'Compress each video on the client so that uploads finish before the timeout',
          'Transcode on each client so that servers store only the finished renditions',
        ],
        answer: 1,
        why: 'Both failures come from doing slow, heavy work inside one request on the API tier: carrying gigabytes and transcoding them. A pre-signed URL sends the bytes straight to object storage, and a completion event queues transcoding for workers that scale separately, while the client is notified when the status reaches ready. More memory and longer timeouts keep servers tied up for minutes, client-side compression still leaves the bytes and the transcoding inside the request, and transcoding on devices brings the client-side problems Acing lists for every device type.',
      },
      refs: [
        { src: 'xu1', ch: 14, sec: 'Video transcoding architecture' },
        { src: 'xu1', ch: 14, sec: 'Speed optimization: parallelize video uploading' },
        { src: 'acing', ch: 12, sec: '12.6' },
        { src: 'xu1', ch: 15, sec: 'Upload flow' },
      ],
    },
  ],
};
