/** Design a search autocomplete system (Xu Vol. 1 ch. 13, Acing ch. 11). */
export const guided = {
  id: 'search-autocomplete',
  title: 'Design a Search Autocomplete System',
  category: 'web-social',
  difficulty: 'medium',
  tags: ['trie', 'top k', 'batch pipeline', 'browser cache', 'sharding'],
  concepts: [
    'trie-typeahead',
    'back-of-envelope',
    'read-write-paths',
    'batch-vs-stream',
    'caching-layers',
    'sharding',
    'hot-partitions',
    'rebalancing-routing',
    'probabilistic-data-structures',
    'graceful-degradation',
  ],
  refs: [
    { src: 'xu1', ch: 13 },
    { src: 'acing', ch: 11, sec: '11.2' },
    { src: 'acing', ch: 11, sec: '11.7' },
    { src: 'acing', ch: 11, sec: '11.9' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'On every keystroke, return the top 5 queries that start with the typed prefix, ranked by historical query frequency (Xu’s scope). The same question is asked as “top k most searched queries”.',
        'Matching is from the start of the query only, with no spell check or autocorrect. Queries are English and contain only lowercase letters; other languages are a follow-up.',
        'Users: 10 M daily active users of a general search box, as on Google or Amazon.',
        'Name the product before assuming web search: a word processor’s autocomplete may fuzzy-match to correct spelling, and an IDE completes exact names from the project itself, so each needs different data and a different architecture (Acing 11.1).',
        'Autocomplete is not search. Search ranks documents from an index that covers every document, may take seconds and returns hundreds of results; autocomplete returns 5–10 strings derived from past searches, almost instantly, and may sample or approximate (Acing 11.2).',
        'Out of scope: personalization, spelling suggestions, real-time trending queries and the search results themselves. Acing’s variant starts with single dictionary words of 6 or more letters, shown after 3 typed characters, and adds phrases later.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Latency: suggestions within 100 ms of each keystroke, the budget reported for Facebook’s typeahead; a slower list stutters (Xu). Acing’s comparison table also targets ~100 ms p99, though its requirements list relaxes this to half a second.',
        'Relevant and sorted: every suggestion starts with the prefix and the list is ordered by popularity or another ranking model.',
        'Scalable and highly available: every keystroke of every user is a request, and answers must keep coming when parts of the system are offline, slow or behind network errors (Xu).',
        'Graceful when it fails: the search box still works without suggestions, so Acing treats autocomplete as non-critical and accepts lower fault tolerance. Serve stale suggestions, or none, rather than block typing.',
        'Loose freshness and accuracy: suggestions may be hours to a week old (Xu rebuilds weekly; Acing asks for 1 day) and counts may be approximate, which allows batch builds, sampling and sketches.',
        'Safety and privacy: hateful, violent, sexually explicit or dangerous suggestions must be removable quickly. Using autocomplete needs no login, but logged search strings are private user data (Acing 11.4).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Searches: 10 M DAU × 10 searches a day = 100 M searches/day. A query averages 4 words × 5 characters = 20 bytes in ASCII (Xu ignores the spaces).',
        'Requests: the client sends one request per typed character, about 20 per search, so 100 M × 20 = 2 B requests/day ÷ 86,400 s ≈ 23,000 QPS. Xu prints ~24,000, but 2 × 10^9 ÷ 86,400 is 23,148. At 2× for peak, ≈ 46,000 QPS (Xu: ~48,000).',
        'New data: 20% of each day’s queries are new strings, so 100 M × 20 B × 20% = 0.4 GB/day, about 150 GB a year of query text before indexes and replicas.',
        'Raw logs: recording every search is 100 M × 20 B = 2 GB/day of query strings plus timestamps. At Acing’s 1 B users the same habits produce 200 GB/day, which is why logs are sampled and rolled up.',
        'Trie size (assumption, not in the books): if the build keeps the 100 M most frequent distinct queries, the trie has at most 100 M × 20 = 2 B nodes; at ~100 B per node (child links plus five cached completions with counts) that is up to ~200 GB. Shared prefixes shrink it, but it can still outgrow one cache server, which is why Xu shards it.',
        'Bandwidth is not the constraint: five ~20-byte strings make a response well under 1 KB, so even 46 K QPS is under 50 MB/s. The request rate and per-request latency are what the design must beat.',
      ],
    },
    {
      name: 'API',
      points: [
        'GET /v1/autocomplete?q=be → 200 { suggestions: [best, bet, bee, be, beer] }, at most 5. The browser sends it as an AJAX request on each keystroke, so the page never reloads; Xu’s requests read search?q=d, search?q=di, search?q=din and so on.',
        'Response header Cache-Control: private, max-age=3600: the user’s browser reuses each answer for an hour, and shared caches must not store it. Google’s search box sends exactly this (Xu).',
        'The server lowercases the prefix and drops other characters. A prefix longer than the 50-character cap returns an empty list, not an error, because a failed suggestion must never disturb typing.',
        'Logging: the search service appends (query, time) to the analytics log when a search is submitted, sampling 1 in N. Only submitted queries are counted, not the prefixes typed on the way.',
        'Internal: PUT /v1/trie delivers a newly built trie to the autocomplete hosts (Acing’s endpoint), and the words service offers GET /v1/words?list=inappropriate plus POST and DELETE /v1/words/{word}, so staff can manage allowed and banned words (Acing 11.7.4).',
        'Moderation: POST /v1/filters { rule } adds a rule to the filter layer, effective from the next request instead of the next rebuild.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Analytics log: append-only, unindexed rows of (query, time), one per submitted search, written once and read in bulk by the aggregators (Xu).',
        'Aggregated data: (query, time, frequency), where time is the start of a week and frequency is the number of times the query was searched that week (Xu).',
        'Trie node as key → value: the key is a prefix and the value its top 5 completions with frequencies, e.g. be → [best: 35, bet: 29, bee: 20, be: 15, beer: 10] (Xu’s example).',
        'Trie DB option 1, a document store such as MongoDB: serialize each weekly trie and store the snapshot whole. Easy to write and to load in one piece, but reading one prefix or changing one node means handling a large blob.',
        'Trie DB option 2, a key-value store: every prefix is a key and that node’s data its value, Xu’s hash-table form of the trie. Any prefix is one get, keys fall into shards by prefix range, and a cache miss is refilled with a single read.',
        'Decision: the key-value form, with the trie cache holding the same pairs in memory. Cost: a query’s entry is repeated in the top-5 list of every prefix on its path, the price of O(1) reads. Acing’s word lists (appropriate, inappropriate and unknown words, each with who added it and when) are small tables in a replicated SQL database.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Two services (Xu): a data gathering service that turns submitted queries into frequencies, and a query service that returns the 5 most frequent queries for a prefix.',
        "Starting point: a frequency table (query, frequency) incremented on every search and read with SELECT * FROM frequency_table WHERE query LIKE 'tw%' ORDER BY frequency DESC LIMIT 5. It works for a small data set; at tens of thousands of QPS the database becomes the bottleneck, because an index finds the matching rows but a short prefix matches millions of them, and all must be sorted.",
        'Final design: writes flow from the search service into analytics logs, through aggregators to workers, which rebuild the trie weekly into the trie DB; the trie cache loads a weekly snapshot. Reads flow from the browser through a load balancer and API servers to a filter layer in front of the trie cache.',
        'Ingestion, processing and querying are separate so each scales on its own: ingestion only accepts and logs requests and must absorb spikes, while processing is the heavy part. Acing calls the split an instance of CQRS, and the ingestion side can simply be the company’s shared logging service.',
        'Only the query service sits on the user’s critical path; everything upstream can run late or stop without breaking typing.',
      ],
      diagram: `Query path (every keystroke)
Browser ─GET ?q=be─► LB ─► API servers ─► Filter layer ─read─► Trie cache
   ▲                                                               ▲
   └── top 5, cached 1 h (private, max-age=3600)                   │
                                   weekly snapshot, refill on miss │
Data gathering path (weekly)                                       │
Search service ─log 1 in N─► Analytics logs ─► Aggregators      Trie DB
                                                    │              ▲
                                                    ▼              │ store
                                             Aggregated data ─► Workers`,
    },
    {
      name: 'Deep dive: the trie and its top-k cache',
      points: [
        'A trie (prefix tree): the root is the empty string, each node is a prefix with up to 26 children, one per letter, and a node that completes a query stores its frequency. Shared prefixes are stored once.',
        'Plain lookup, for a prefix of length p with c nodes below it: find the prefix node, O(p); collect every complete query in its subtree, O(c); sort them to take the top k, O(c log c). With k = 2 and the prefix “tr”, the subtree holds tree: 10, true: 35 and try: 29, so the answer is true, try (Xu’s example).',
        'That is too slow: for a one- or two-letter prefix, c is a large share of the whole trie, and the work repeats on every keystroke.',
        'Cap the prefix length: users rarely type long queries, so limiting prefixes to a small number such as 50 characters makes finding the node O(1).',
        'Cache the top k at every node: each node keeps its 5 most frequent completions, so the answer is read straight from the prefix node in O(1), with no subtree walk and no sort.',
        'Decision: both optimizations. Cost: every query is copied into the lists of all its ancestors, which multiplies memory (Xu accepts trading space for time), and changing one count rewrites the lists of every ancestor up to the root, so the trie is rebuilt in batches rather than updated per search.',
      ],
      diagram: `Trie as prefix → cached top 5 (a trie holding only these five queries)
prefix   cached completions (query: frequency)
b        best: 35, bet: 29, bee: 20, be: 15, beer: 10
be       best: 35, bet: 29, bee: 20, be: 15, beer: 10
bee      bee: 20, beer: 10
beer     beer: 10
bes      best: 35
best     best: 35
bet      bet: 29
lookup(“be”): walk b → e (at most 50 steps), return the cached list`,
    },
    {
      name: 'Deep dive: the data gathering service',
      points: [
        'Updating the trie on every search fails twice over: users enter billions of queries a day, so per-search updates would slow the query service, and the top suggestions barely change once the trie is built (Xu).',
        'Freshness depends on the product: a Twitter-like service needs near-real-time suggestions, while most Google keywords keep the same top completions from day to day. Ask the interviewer; Xu assumes a weekly rebuild.',
        'Pipeline (Xu): analytics logs (raw, append-only, unindexed) → aggregators, which sum each query’s frequency per period (short windows for real-time products, a week for most) → aggregated data → workers, servers running scheduled asynchronous jobs that build the trie and store it in the trie DB.',
        'The trie cache is a distributed in-memory cache that takes a weekly snapshot of the trie DB and serves every read; the DB is the persistent copy that rebuilds or refills the cache.',
        'Publish atomically: write the new trie under a new version and switch readers once it is complete, so no request sees a half-built trie (general practice, not in the books; Xu simply has the new trie replace the old one).',
        'Decision: weekly batch aggregation and a full rebuild. Cost: a query that suddenly becomes popular, such as breaking news, stays invisible until the next build, and a build takes too long to run often; trending suggestions need a separate streaming path.',
      ],
    },
    {
      name: 'Deep dive: building the trie in stages',
      points: [
        'Acing’s pipeline: shared logging service → word processing ETL job → word count table → weighted trie generator → autocomplete hosts. In a weighted trie each completion carries a weight, and a prefix returns its completions by decreasing weight: “ba” returns bay (4) before bat (2).',
        'Daily DAG: fetch yesterday’s search logs into temporary storage such as HDFS; split the strings into words, lowercase them and keep letters-only words of at least 6 characters; filter out inappropriate words; count (MapReduce, or a count-min sketch if approximate counts suffice); filter for appropriate words while, in parallel, recording popular unknown words for staff to classify; generate the trie; send it to the hosts.',
        'Each step is its own task in a scheduler such as Airflow, reading the previous stage’s output and writing its own. These jobs run for hours, so a crash reruns one stage instead of the whole build, and a stage such as the fuzzy-matching spell corrector can be replaced without touching the rest. The word lists are a few MB, so the filters are map joins (Hive) or broadcast hash joins (Spark) that copy the list to every node.',
        'Shipping: the result is a few MB of JSON, small enough to build on one host and copy to every host. Write it to object storage such as S3 or to a document database; hosts fetch it daily at random times or with jitter, so they never hit the store all at once, and a CDN serves it to a geographically spread audience.',
        'Phrases (Acing 11.10): keep only the most popular phrases so the trie stays small, cap suggestions at about 30 characters (or the 90th-percentile query length), drop any phrase containing an inappropriate word and stop requiring dictionary words. Inappropriate phrases such as stereotypes, misinformation or libel still need heuristics plus machine learning.',
        'Decision: Xu’s phrase-level trie, built by Acing’s staged and filtered pipeline, with sketch counts where accuracy allows. Cost: an orchestrated multi-stage pipeline to run and monitor, and approximate counts can swap two suggestions with similar frequencies.',
      ],
    },
    {
      name: 'Deep dive: the query service',
      points: [
        'Read path (Xu): the load balancer routes the AJAX request to an API server, which reads the prefix’s top 5 from the trie cache. On a miss, when a cache server is out of memory or offline, it reads the trie DB and writes the entry back, so later requests for that prefix hit the cache.',
        'Browser caching: suggestions change little within an hour, so responses carry Cache-Control: private, max-age=3600. “private” allows only this user’s browser to cache the answer, not a shared cache; max-age sets the 1-hour window. Retyping a prefix, or deleting back to one, is then answered locally.',
        'Data sampling: logging every search costs processing power and storage, so the system logs only 1 of every N requests; popular queries still dominate the sample.',
        'Fewer, more useful requests: Acing waits for 3 typed characters and suggests only words of at least 6 letters, since completing a shorter word saves one or two keystrokes. Sending a request only after a short pause in typing (debouncing) is general practice, not in the books.',
        'Client-side lookup (Acing 11.8): a trie of a few MB can be downloaded when the app loads and searched in the browser, with no request per keystroke, no gaps on a flaky network and no suggestions changing mid-word when a new trie lands. A phrase trie of many GB cannot ship that way.',
        'Decision: stateless API servers in front of an in-memory trie cache, with 1-hour browser caching and 1-in-N logging. Cost: a user can see suggestions up to an hour older than the trie, including one the filter has just removed, and a cache miss pays a database round trip.',
      ],
    },
    {
      name: 'Deep dive: trie operations',
      points: [
        'Create: workers build the trie from the aggregated data, whose source is the analytics log or database (Xu).',
        'Update, option 1 (Xu’s choice): build a new trie every week and replace the old one whole.',
        'Update, option 2: change one node in place, together with every ancestor up to the root, because each ancestor caches the top queries beneath it. Raising beer from 10 to 30 rewrites the lists at beer, bee, be, b and the root. It is slow, so it suits only a small trie.',
        'Delete: a filter layer in front of the trie cache drops hateful, violent, sexually explicit or dangerous suggestions by rule, immediately and with rules that can change at any time; the rows are then deleted physically from the database asynchronously, so the next build does not contain them.',
        'A filtered list comes up short (4 of 5) unless each node caches a few spare completions beyond k, say 8, and the filter returns the first 5 that pass (general practice, not in the books).',
        'Decision: weekly replacement for updates and the filter layer for deletes. Cost: a full rebuild every week, one more check per request, and filter rules that people must curate; Acing’s words service gives staff a UI for that.',
      ],
    },
    {
      name: 'Scaling the trie storage',
      points: [
        'Naive sharding by first character (English only): a–m and n–z on 2 servers, a–i, j–r and s–z on 3, up to 26 servers. Beyond 26, shard on the second or third character, so queries starting with a split into aa–ag, ah–an, ao–au and av–az.',
        'Equal letter ranges are skewed: far more words start with c than with x, so some shards store and serve far more than others (Xu).',
        'Shard map manager (Xu): analyze the historical distribution of queries and keep a lookup database from prefix range to shard, for example s alone on one shard and u to z together on another when their query volumes are similar. API servers cache the map and send each prefix to its shard.',
        'Every lookup still touches one shard, because a prefix’s node and its cached top 5 live on the shard that owns its leading characters. Replicas of each shard add read capacity and survive node failures.',
        'At 10× (about 460 K QPS at peak), reads grow tenfold but the trie grows only with the number of distinct queries kept, so add replicas per shard before adding shards. The shortest prefixes are the hottest keys, and browser caches absorb most repeats of them.',
        'Decision: range shards on leading characters, sized from historical traffic, each replicated. Cost: the map must be recomputed as traffic shifts, and moving a range means copying its part of the trie.',
      ],
    },
    {
      name: 'Cutting log storage: rollups and sampling',
      points: [
        'At Acing’s scale, 1 B users × 10 searches × 20 characters = 200 GB of search strings a day; keeping 12 months, with old data deleted monthly, is 200 GB × 365 ≈ 73 TB for that column alone, and a word count over all of it takes many hours.',
        'Tables in sequence, each feeding the next: raw searches (timestamp, user ID, string) → words (date, word) → dictionary words (date, user ID, word) → word counts → weighted trie. The raw table also serves other uses, such as analytics on trending terms (Acing 11.9).',
        'Rollups: aggregate by hour, then by day, week and month, overwriting each input with its rollup, so at any time there is 1 day of raw data, 4 weeks rolled up by week and 11 months by month. Keeping only the top 10–20% of strings in each rollup shrinks it further.',
        'Retention: keep the logging service’s raw searches for only 14–30 days, 2.8–6 TB, and build the daily trie from the weekly or monthly rollups.',
        'Sampling (Acing 11.8), when accuracy can be traded, e.g. storing ~10% of searches: sampling raw strings is simplest and least accurate, and needs a large sample to hold enough 6-letter words; sampling after splitting and length filtering skips the costly appropriateness filter; sampling after that filter is most accurate and most complex. A sample one host can process builds faster, is easier to test before release and needs far less hardware.',
        'Decision: rollups with short raw retention, plus sampling only if the product accepts the accuracy loss. Cost: more pipeline stages to maintain, and a long-tail query that fell out of a rollup’s top 20% cannot recover its history later.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Trie cache node down: its replicas keep serving, a replacement warms from the trie DB, and misses meanwhile fall through to the DB and refill the cache (Xu’s miss path).',
        'Trie DB down: the cache already holds the whole current trie, so reads continue; only refills and the next publish wait.',
        'A build fails or produces garbage: the previous trie stays live, so users get last week’s suggestions rather than an outage. DAG tasks rerun from the failed stage (Acing 11.7.1), and each new trie is compared with the last one (size, top prefixes, empty results) before it is published (general practice, not in the books).',
        'Upstream down: if the logging service, words service or object store fails, hosts keep serving the trie and word lists they hold in memory; Acing lists returning outdated suggestions as the graceful degradation for this case.',
        'Query service slow or down: the client gives up after a short timeout and shows no suggestions, while search itself keeps working, because autocomplete is a non-critical feature (Acing 11.4).',
        'Overload and abuse: a rate limiter in front of the service stops DoS traffic (Acing 11.12), and API servers are stateless, so the load balancer routes around a dead one.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Latency: p99 from keystroke to rendered list against the 100 ms budget, server-side p99 split by trie-cache hit and miss, and the cache hit ratio per shard.',
        'Load: QPS per shard, where growing skew means the shard map is out of date, and requests per submitted search, which browser caching and the 3-character minimum should keep well below 20.',
        'Quality: searches that return no suggestions, which Acing logs as a sign of bugs in the trie generator, and how often users pick a suggestion and at which position, the click feedback both search and autocomplete log (Acing 11.2).',
        'Freshness: age of the trie in service, build duration and the time of the last successful build; page when the live trie is two build cycles old.',
        'Pipeline and safety: rows in and out of each stage (a sudden drop means a broken split or filter), popular unknown words waiting for review, filter-layer removals and user reports of offensive suggestions.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a trie with a 50-character prefix cap and the top 5 cached at every node, stored as prefix → top 5 in a key-value trie DB and served from a distributed in-memory trie cache; weekly rebuilds from sampled, aggregated logs; 1-hour browser caching; a filter layer for deletions; shards by leading characters, sized by a shard map.',
        'Tradeoffs accepted: memory for O(1) lookups, up to a week of staleness plus an hour in browsers, approximate counts from sampling, and filter rules curated by hand.',
        'Other languages and countries (Xu): store Unicode characters in trie nodes instead of 26 letters, and when top queries differ by country, build a trie per country and serve it from CDNs near its users.',
        'Trending queries (Xu): the weekly build is too slow, so shard to shrink the working set, give recent searches more weight in the ranking, and process logs as streams with tools such as Kafka, Spark Streaming or Storm. Acing’s Lambda architecture adds a fast, approximate pipeline beside the slow, accurate one.',
        'Next steps (Acing 11.12): personalization from a user’s own history, skipping recounts of very common words, and a spelling-suggestion service evaluated with A/B tests.',
      ],
    },
  ],
  summary:
    'Autocomplete returns the top 5 completions of a prefix, ranked by historical frequency, within ~100 ms. At 10 M DAU × 10 searches × ~20 keystrokes that is 2 B requests a day, ≈ 23 K QPS and ~46 K at peak. A SQL LIKE query sorted by frequency cannot keep up, so the core is a trie with prefixes capped at 50 characters and the top 5 cached at every node, which makes each lookup O(1) at the cost of memory and expensive updates. A data gathering service turns append-only, sampled search logs into weekly frequencies; workers rebuild the trie, store it as prefix → top 5 in a key-value trie DB and load it into a distributed trie cache. Stateless API servers read the cache, refill misses from the DB and return answers that browsers cache for an hour. A filter layer hides harmful suggestions at once, and the trie is sharded by leading characters through a shard map built from historical traffic. Trending queries need a streaming path; other languages and countries get their own tries.',
};

export const practice = {
  prompt:
    'Design search autocomplete for a search engine with 10 M daily active users: on every keystroke, return the 5 most popular queries that start with the typed prefix, within 100 ms.',
  stages: [
    {
      q: 'What do you clarify before designing, and how does autocomplete differ from search?',
      sample:
        'I would confirm prefix-only matching, the top 5 suggestions ranked by historical query frequency, English lowercase queries, no spell check, and 10 M daily users with a 100 ms response budget. Suggestions may be up to a week stale, which allows a batch build. Unlike search, which ranks documents from an index over every document and may take seconds, autocomplete returns a handful of strings built from past queries and can rely on sampling and approximation.',
      keywords: [
        ['prefix', 'beginning'],
        ['top 5', 'five', 'top k'],
        ['frequency', 'popularity', 'popular'],
        ['100 ms', 'latency', 'milliseconds'],
        ['stale', 'freshness', 'weekly', 'batch'],
        ['search vs autocomplete', 'documents'],
      ],
    },
    {
      q: 'Estimate the request rate, the peak, and how much new data arrives each day.',
      sample:
        '10 M users × 10 searches is 100 M searches a day, and every typed character sends a request, about 20 per search, so 2 B requests a day ÷ 86,400 s ≈ 23 K QPS, about 46 K at peak. At 20 bytes per query with 20% of queries new each day, stored data grows by about 0.4 GB a day. Bandwidth is small; the hard part is answering each keystroke within 100 ms.',
      keywords: [
        ['qps', 'per second'],
        ['peak', '46 k', '48 k'],
        ['20 bytes', 'bytes'],
        ['0.4 gb', 'gb', '400 mb'],
        ['request per keystroke', 'keystroke', 'character'],
      ],
    },
    {
      q: 'Define the API, and say how the trie is stored.',
      sample:
        'GET /v1/autocomplete?q=be returns up to 5 suggestions; the browser sends it as an AJAX request per keystroke, and the response carries Cache-Control: private, max-age=3600 so the browser reuses it for an hour. Logs are append-only rows of query and time, aggregated into weekly query and frequency rows. I would store the trie in a key-value store as prefix → top 5 completions with counts, so any prefix is a single get, rather than as one serialized snapshot in a document store.',
      keywords: [
        ['get', 'endpoint'],
        ['cache-control', 'max-age', 'browser cache'],
        ['key-value', 'key value'],
        'prefix',
        ['document store', 'serialized', 'snapshot'],
        ['aggregated', 'weekly'],
      ],
    },
    {
      q: 'Walk through the high-level design: how searches become suggestions, and how a keystroke is answered.',
      sample:
        'The data gathering service reads append-only analytics logs; aggregators sum each query’s frequency per week, and workers rebuild the trie weekly and store it in the trie DB, from which a distributed trie cache loads a snapshot. A keystroke goes through the load balancer to stateless API servers, which read the prefix’s cached top 5 from the trie cache and refill it from the DB on a miss, while a filter layer removes unwanted suggestions. Browser caching and logging only 1 in N searches keep the load down.',
      keywords: [
        ['analytics log', 'logs'],
        ['aggregator', 'aggregate'],
        ['worker', 'rebuild', 'weekly'],
        ['trie cache', 'cache'],
        ['api server', 'load balancer'],
        ['filter layer', 'filter'],
      ],
    },
    {
      q: 'Why does a plain trie miss the latency target, which two optimizations fix it, and what do they cost?',
      sample:
        'A plain trie finds the prefix node in O(p), then walks every node below it and sorts the results, O(c) plus O(c log c), and for a one-letter prefix that is most of the trie. Limiting prefixes to about 50 characters makes finding the node constant time, and keeping the top 5 completions at every node makes the answer a single read, so a lookup is O(1). The price is memory, because each query appears in the lists of all its ancestors, and expensive updates, because changing one count rewrites every ancestor, which is why the trie is rebuilt weekly.',
      keywords: [
        ['subtree', 'walk', 'traverse'],
        ['sort', 'c log c'],
        ['cap the prefix length', '50', 'limit'],
        ['top 5 at every node', 'top k', 'each node'],
        ['memory', 'space'],
        ['ancestor', 'ancestors'],
      ],
    },
    {
      q: 'What fails or goes stale, and how does the design cope? How do you handle a trending query and a takedown?',
      sample:
        'If a trie cache node dies, replicas serve its prefixes and misses refill from the trie DB; if the weekly build fails, last week’s trie keeps serving, so users see stale suggestions rather than none. Shards split by first letter are skewed, so a shard map manager assigns prefix ranges from historical traffic. A harmful suggestion is hidden at once by the filter layer and deleted from the data before the next build. A breaking-news query stays invisible until the next rebuild, so trending needs a streaming pipeline that weights recent searches.',
      keywords: [
        ['replica', 'replicas'],
        ['stale', 'last week'],
        ['shard map', 'skew', 'skewed'],
        ['filter layer', 'filter'],
        ['streaming', 'stream'],
        ['refill', 'miss'],
      ],
    },
  ],
  summary:
    'I would split the system into a data gathering service and a query service. At 10 M DAU × 10 searches × ~20 keystrokes the query side takes ≈ 23 K QPS (~46 K at peak) within a 100 ms budget, so lookups come from a trie whose prefixes are capped at 50 characters and whose every node caches its top 5 completions, making each lookup O(1). Sampled search logs are aggregated into weekly frequencies; workers rebuild the trie weekly into a key-value trie DB (prefix → top 5), and a distributed trie cache serves it to stateless API servers, which refill misses from the DB. Browsers cache answers for an hour, a filter layer hides harmful suggestions until they are deleted from the data, and the trie is sharded by leading characters using a shard map built from historical traffic. Trending queries would need a streaming pipeline, and other countries and languages get their own Unicode tries.',
};
