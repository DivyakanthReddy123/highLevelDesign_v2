/** Module 04 — Caching & CDN. What to cache and where, how to keep it correct under writes, and how to survive cache failures. */
export default {
  id: 'caching',
  title: 'Caching & CDN',
  summary: 'Decide what to cache and where, keep caches correct under writes, and stop cache failures from taking the database down.',
  cards: [
    {
      id: 'caching-layers',
      title: 'Caching and where to cache',
      difficulty: 'easy',
      meaning:
        'A cache keeps a copy of data that is expensive to fetch or compute in faster storage closer to the reader, so repeat reads skip the slow path. Caches sit at every hop: browser, CDN, API gateway, the service’s own memory, a shared cache such as Redis or Memcached, and the database’s buffer pool.',
      why: 'Reads usually outnumber writes and concentrate on a small hot set. Serving them from memory turns milliseconds of database work into sub-millisecond lookups and cuts database load by the hit ratio: at 90% hits the database sees only 10% of reads.',
      when: 'Read-heavy paths with skewed popularity (profiles, product pages, URL redirects), results that are expensive to build (joins, aggregations, rendered pages), and data that may be seconds or minutes stale. Xu’s test: read frequently, modified infrequently.',
      example:
        'A product page takes 50 K reads/s and 200 writes/s. Images and JS come from the CDN; product JSON comes from Redis with a 5-minute TTL. At a 95% hit ratio PostgreSQL serves 2.5 K reads/s instead of 50 K, but if a Redis node failure drops the ratio to 80%, database reads jump to 10 K/s.',
      types: [
        'Client cache (browser, mobile app)',
        'CDN and reverse-proxy or API-gateway cache',
        'In-process cache (per-host memory)',
        'Distributed cache (Redis, Memcached)',
        'Database buffer pool and OS page cache',
      ],
      tradeoffs:
        'Every cached copy can be stale, and someone must own invalidation. Memory costs far more per GB than disk, a cold or failed cache sends its full load to the database, and each layer is one more place where data can be wrong and one more component to monitor.',
      phrase:
        'Reads outnumber writes 250 to 1 with a small hot set, so I’d put Redis with a TTL in front of PostgreSQL and size the database to survive a cold cache.',
      hook: 'Hot, read-heavy, expensive, stale-tolerant.',
      tldr: 'Cache hot, read-heavy, expensive data at the closest layer you can still keep correct.',
      details: [
        'Hit ratio sets database load: database reads = total reads × (1 − hit ratio). Going from 90% to 99% hits cuts database reads 10×, and losing the cache reverses it, so the database must survive a cold cache or the backend must rate-limit (Acing 4.8).',
        'Match the layer to the data: browser and CDN caches for public, versioned content, which then never reaches your servers; a gateway or reverse proxy for whole public responses keyed by method and URI; in-process memory for tiny, very hot, rarely changing data such as feature flags; Redis or Memcached for shared objects and query results.',
        'In-process caching costs a memory access (~100 ns), but each host caches separately: with random load balancing every host misses on every key at least once, holds its own copy and loses it on each deploy. A shared Redis or Memcached tier costs a network round trip (~0.5 ms inside a data center) but is shared and survives deploys (Acing 4.9).',
        'Xu’s checklist before adding a cache: use it for data read often and changed rarely; set an expiration policy that is neither too short nor too long; decide how the cache stays consistent with the store; avoid a single cache server as a single point of failure; overprovision memory; pick an eviction policy.',
        'Never make a cache the source of truth for money, inventory or entitlements: Redis persists asynchronously and Memcached not at all, so a restart can lose or roll back data. Acing adds two exclusions: private data such as bank account details must never be cached, and real-time data such as stock prices should not be.',
      ],
      quiz: {
        q: 'Your API serves 40 K reads/s at a 95% Redis hit ratio, and the database tops out near 6 K reads/s. Which statement about this design is correct?',
        choices: [
          'Raising hits from 95% to 99% would cut database reads by only about 4%',
          'Restarting all of Redis is safe because only misses reach the database',
          'A drop to 80% hits would push the database past its 6 K reads/s limit',
          'The database sits idle at 95% hits, so it needs no spare capacity',
        ],
        answer: 2,
        why: 'Database reads scale with 1 − hit ratio: 5% of 40 K is 2 K reads/s, but 20% is 8 K, past the 6 K limit. The tempting “about 4%” confuses the hit ratio with the miss rate: 95% → 99% cuts misses from 2 K to 400 reads/s, an 80% drop. A full restart misses on every key, and the database already serves 2 K reads/s of misses, so it is not idle.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Considerations for using cache' },
        { src: 'acing', ch: 4, sec: '4.8' },
        { src: 'acing', ch: 4, sec: '4.9' },
        { src: 'acing', ch: 4, sec: '4.10' },
      ],
    },
    {
      id: 'cache-aside',
      title: 'Cache-aside (lazy loading)',
      difficulty: 'medium',
      meaning:
        'The application talks to the cache and the database separately: on a read it checks the cache, and on a miss it reads the database, writes the result into the cache with a TTL and returns it. Data enters the cache only when someone first asks for it.',
      why: 'It is the simplest pattern that cuts database reads. The cache holds only requested data, so capacity follows demand, and a cache outage degrades to slower reads rather than errors because the application can always fall back to the database.',
      when: 'The default for read-heavy data in code you control: user profiles, product details, URL mappings, permission lookups. Acing recommends it for read-heavy loads, and it works with any database because the cache knows nothing about the store behind it.',
      example:
        'GET /products/42: GET product:42 from Redis; on a miss, SELECT the row from PostgreSQL, SET product:42 with EX 300 and return it. On update: commit the new row, then DEL product:42 so the next read reloads it. At 95% hits, 30 K reads/s become 1.5 K database queries/s.',
      types: [
        'Cache-aside with TTL only',
        'Cache-aside with delete on write',
        'Negative caching of not-found results',
        'Aggregated values (one key for several queries)',
        'Write-around paired with cache-aside',
      ],
      tradeoffs:
        'Every miss pays three hops (cache read, database read, cache write), so a miss is slower than having no cache. Data can be stale until the TTL expires or the key is deleted, and the application owns all correctness logic, including races between concurrent readers and writers.',
      phrase:
        'I’d use cache-aside: read Redis first, on a miss load from the database and set the key with a TTL, and on writes commit first and then delete the key.',
      hook: 'Miss, load, fill, return.',
      tldr: 'The application checks the cache, loads from the database on a miss and fills the cache itself.',
      details: [
        'Negative caching stores a “not found” marker for a short TTL (say 30 s), so floods of lookups for missing IDs, from bots or bugs, stop at the cache. The risk: an object created inside that window stays invisible, so the create path must delete the marker and the TTL must stay short.',
        'The stale-set race: reader A misses and reads v1; writer B commits v2 and deletes the key; A’s delayed SET then writes v1 back, where it stays until the TTL. Mitigations: a short TTL, a second delete shortly after the write, or a lease on the set. Facebook’s memcache leases reject a set whose token a delete has invalidated.',
        'Acing’s advantages: only requested data is cached, so capacity is easy to size; one cache value can hold the results of several database queries, such as a fully assembled product card; and it is simple. Its costs: stale data when writes go straight to the database, and slower misses.',
        'If the cache cluster fails, every request falls through to the database at once. Protect the fallback path with short timeouts on cache calls, a circuit breaker that skips a sick cache, and rate limiting sized to what the database can actually serve.',
        'Version the cached format in the key (product:v3:42). A deploy that changes the cached object’s shape then reads only new-format entries, and old keys simply expire instead of breaking deserialization in the new code.',
      ],
      quiz: {
        q: 'Product reads use cache-aside with a 1-hour TTL against a single PostgreSQL primary; writes commit, then delete the key. Occasionally a product shows its old price for up to an hour. What is the most likely cause?',
        choices: [
          'A slow reader loaded the old row before the commit and set it after the delete',
          'Redis evicted the key under memory pressure and kept serving a stale copy',
          'The delete must run before the commit, so this write order is the bug',
          'A Redis replica answered a read before the delete had replicated to it',
        ],
        answer: 0,
        why: 'This is the stale-set race: a read that started before the commit finishes after the delete and writes the old value back, where it lives until the TTL. Deleting before the commit widens the window, because any read during the transaction reloads the old row. Replica lag explains milliseconds of staleness, not an hour, and eviction removes keys rather than serving them.',
      },
      refs: [
        { src: 'acing', ch: 4, sec: '4.8' },
        { src: 'xu1', ch: 1, sec: 'Cache tier' },
        { src: 'xu1', ch: 1, sec: 'Considerations for using cache' },
      ],
    },
    {
      id: 'cache-write-strategies',
      title: 'Read-through, write-through, write-around and write-back',
      difficulty: 'medium',
      meaning:
        'Rules for which component loads and writes cached data: read-through (the cache loads from the database on a miss), write-through (each write updates the cache and the database synchronously), write-around (writes go only to the database) and write-back, or write-behind (writes land in the cache and are flushed to the database later).',
      why: 'The choice sets the freshness, write latency and durability of cached data. Write-through keeps the cache current at the price of slower writes, write-back makes writes fast but can lose acknowledged data, and write-around keeps memory free of data nobody reads.',
      when: 'Read-through when a library or proxy can own loading (an in-process loading cache, DAX in front of DynamoDB); write-through for data read right after it is written, such as profile settings; write-around for write-once data (logs, uploads, bulk imports); write-back only where losing recent writes is acceptable, such as view counters.',
      example:
        'A view counter takes 20 K increments/s. Write-back keeps the counts in Redis and flushes each active video’s total every 10 s, turning 20 K database writes/s into one UPDATE per active video per flush. A Redis crash loses at most 10 s of views, which the product accepts; account balances never take this path.',
      types: [
        'Cache-aside (application loads on miss)',
        'Read-through (cache loads on miss)',
        'Write-through (cache and database on every write)',
        'Write-around (database only; cache fills on read)',
        'Write-back / write-behind (cache now, database later)',
      ],
      tradeoffs:
        'Write-through adds cache latency to every write and caches data that may never be read (Acing suggests a TTL to limit the waste). Write-back can lose acknowledged writes if a node dies before flushing, so the cache itself needs replication and high availability. Read-through hides the loader but, unlike cache-aside, cannot combine several queries into one cached value.',
      phrase:
        'For the view counter I’d accept write-back to Redis with a 10-second flush, since losing seconds of views is tolerable; orders and balances go to the database first, with cache-aside reads.',
      hook: 'Who loads, who writes, and when.',
      tldr: 'Read-through moves loading into the cache; write strategies trade write latency against freshness and durability.',
      details: [
        'Read-through and cache-aside differ only in who loads on a miss: in cache-aside the application queries the database and fills the cache; in read-through the cache, or a library wrapping it, calls a loader. Xu Vol. 1 calls the application-driven flow “read-through”, so name the mechanism, not just the label.',
        'Write-through is only as consistent as its failure handling: if the cache update succeeds and the database write fails, readers see data that was never stored. Write the database first or treat the pair as one operation, and keep cache-aside loading as well, because a new cache node starts empty (Acing’s cold-start problem).',
        'Write-back gives the fastest writes and can coalesce many updates to one key into a single database write, but acknowledged writes exist only in cache memory until the flush, and Redis persists to disk asynchronously if at all (DDIA). Acing notes the cache then needs high availability, which conflicts with tuning it purely for latency.',
        'Write-around suits data written once and read rarely or much later, such as audit logs, uploaded files and bulk imports: writing it through would evict hot entries to make room for cold ones. The cost is a miss on the first read after each write.',
        'Make write-back flushes idempotent: writing the absolute total (views = 10,482, guarded so a late retry cannot lower it) can be retried safely, while writing deltas (+37) double-counts whenever a timed-out flush is retried.',
      ],
      quiz: {
        q: 'To cut write latency, a team caches shopping carts in Redis with write-back, flushing to MySQL every 30 s. What is the main risk they accepted?',
        choices: [
          'Cart reads are stale, because the cache lags behind MySQL by up to 30 s',
          'Every cart write now waits for both Redis and MySQL to acknowledge it',
          'The first read of each cart misses, because writes bypass the cache',
          'A Redis node failure loses up to 30 s of cart edits already acknowledged',
        ],
        answer: 3,
        why: 'With write-back the cache holds the only copy of recent writes until the flush, so a node failure loses edits the user saw succeed. Reads are not stale: the cache is ahead of MySQL, not behind it. Waiting on both stores describes write-through, and first-read misses describe write-around.',
      },
      refs: [
        { src: 'acing', ch: 4, sec: '4.8' },
        { src: 'xu1', ch: 1, sec: 'Cache tier' },
        { src: 'ddia', ch: 3, sec: 'Other Indexing Structures' },
      ],
    },
    {
      id: 'ttl-eviction',
      title: 'TTL and eviction policies',
      difficulty: 'easy',
      meaning:
        'Expiration removes an entry when its time-to-live (TTL) runs out, bounding how stale it can get; eviction removes entries when the cache is full, choosing victims by a policy such as least recently used (LRU), least frequently used (LFU) or first in, first out (FIFO).',
      why: 'Without a TTL, one missed invalidation leaves wrong data in the cache forever; with a poor eviction policy, cold keys push out hot ones and the hit ratio collapses. TTL bounds staleness and eviction bounds memory, and together they decide how much load reaches the database.',
      when: 'Every entry needs a TTL derived from how much staleness the product tolerates. Eviction policy matters whenever the working set is larger than cache memory, which is the normal state of a large cache.',
      example:
        'Per-key TTLs from freshness needs: public profile 10 min, trending list 30 s, feature flags 5 s, static catalog 1 h, each with ±10% random jitter. Redis runs with maxmemory set and allkeys-lfu, and the dashboard tracks hit ratio, evictions/s, memory used and database queries caused by misses.',
      types: [
        'TTL expiration (fixed or sliding)',
        'LRU (least recently used)',
        'LFU (least frequently used)',
        'FIFO and random replacement',
        'TTL jitter',
      ],
      tradeoffs:
        'A long TTL raises the hit ratio and the staleness window together; a short one keeps data fresh but sends more reads to the database. LRU adapts quickly but one large scan can flush the hot set; LFU resists scans but is slow to forget keys that were popular yesterday.',
      phrase:
        'I’d derive each TTL from how stale users may see the data, add jitter so keys don’t expire together, use LRU or LFU eviction, and watch hit ratio and evictions.',
      hook: 'TTL bounds staleness; eviction bounds memory.',
      tldr: 'TTL decides how long an entry may live; eviction decides what goes when memory runs out.',
      details: [
        'Derive the TTL from a requirement, not a habit: ask how stale a user may see this data. Xu warns that too short an expiry reloads the database constantly and too long serves stale data. A TTL is also the safety net that eventually corrects any invalidation bug.',
        'Add jitter: keys written together (a warm-up, a bulk import) with one TTL also expire together and send a burst of misses to the database. Randomizing each TTL by ±10% spreads those expirations out.',
        'Xu names LRU the most popular policy, with LFU and FIFO for other patterns; Acing also lists random replacement and LIFO. LRU suits recency-driven access (feeds, sessions), LFU suits stable popularity (catalog items), and FIFO is cheap but ignores access entirely.',
        'Redis defaults to maxmemory-policy noeviction, which rejects writes once memory is full; a pure cache should use allkeys-lru or allkeys-lfu. Its LRU is approximate: it samples a few keys per eviction instead of maintaining an exact list.',
        'Watch four signals: hit ratio (a fall means the working set outgrew memory or keys churn), evictions of unexpired keys (a sustained rate means the cache is undersized), memory used against the limit, and database queries caused by misses. Xu also advises overprovisioning memory by a margin.',
      ],
      quiz: {
        q: 'After a marketing push, the cache hit ratio falls from 97% to 85% while evictions of unexpired keys climb steadily. TTLs have not changed. What is the best fix?',
        choices: [
          'Shorten all TTLs so entries expire before eviction reaches them',
          'Add cache memory or shards, because the working set outgrew the cache',
          'Switch eviction from LRU to FIFO so new keys stop pushing out old ones',
          'Add a database read replica so it can absorb the extra misses for good',
        ],
        answer: 1,
        why: 'Evictions of keys that have not expired mean the cache is too small for the working set, so hot keys are pushed out before they are reused; more memory or shards restores the hit ratio. Shorter TTLs remove entries even sooner, FIFO ignores which keys are hot, and a replica treats the symptom while the database keeps paying for misses the cache could have absorbed.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Considerations for using cache' },
        { src: 'acing', ch: 4, sec: '4.11' },
      ],
    },
    {
      id: 'cache-invalidation',
      title: 'Cache invalidation and consistency',
      difficulty: 'hard',
      meaning:
        'Keeping cached copies consistent with the source of truth after writes: deleting or replacing entries when data changes in caches you control, and changing the name of the data (versioned keys, fingerprinted files) for caches you cannot reach, such as browsers.',
      why: 'The database and the cache are updated by separate, non-atomic operations, so concurrent requests and partial failures can leave the cache holding an old value indefinitely. Xu names the root cause: the writes to the store and to the cache are not in a single transaction.',
      when: 'Whenever cached data is mutable and users notice staleness: prices, permissions, profile edits, stock levels shown before checkout. The stricter the requirement, the more mitigations you stack, and reads that need strong consistency bypass the cache entirely.',
      example:
        'A price update in MySQL: UPDATE products SET price = 19 WHERE id = 42, COMMIT, then DEL product:42 in Redis, with a 5-minute TTL as a backstop. A CDC consumer tailing the binlog issues the same DEL with retries, so if the app crashes between COMMIT and DEL the old price lasts only as long as the CDC lag.',
      types: [
        'Delete on write, after commit',
        'Update on write (set the new value)',
        'TTL expiry as a backstop',
        'Versioned keys and fingerprinted files',
        'Event-driven invalidation from CDC',
      ],
      tradeoffs:
        'Each mitigation narrows the stale window rather than closing it: delete-after-commit keeps a rare race, CDC adds a pipeline to run and a lag, versioned keys cost a version lookup and leave old entries to expire, and short TTLs lower the hit ratio. Reads that must be current have to go to the database.',
      phrase:
        'On writes I’d commit to the database, then delete the cache key, never update it. A CDC consumer repeats the delete in case we crash, and a short TTL bounds whatever slips through.',
      hook: 'Commit, then delete; never update.',
      tldr: 'Delete after commit, back it up with change events and a TTL, and rename what you cannot delete.',
      details: [
        'Delete-then-update is the wrong order. Writer W deletes product:42 and begins its transaction; reader R misses, reads the old row (W has not committed) and caches it; W commits. The cache now holds the old price until the TTL, and the window is W’s whole transaction.',
        'Update-then-delete can still race, but narrowly: R must read the old row before W commits and write it to the cache after W’s delete, so R’s cache write must be slower than W’s entire commit and delete. A short TTL or a second delete a moment later covers it; a lease or version check on the set closes it.',
        'Delete rather than update. If two writers commit A then B but their cache writes arrive B then A, the cache keeps A for good: the dual-write race DDIA describes for a database and a search index. Deletes are idempotent and order-insensitive, and they skip computing values nobody may read.',
        'Dual writes also fail partially: the commit succeeds and the delete is lost to a crash. Event-driven invalidation tails the database’s change log (CDC) and deletes keys in commit order with retries; Facebook’s memcache deployment, the paper Xu cites, invalidates from the MySQL commit log. Beware lagging replicas: a miss served by one can re-cache the old row.',
        'Acing 4.11 splits the problem: in a caching service you can delete or replace entries directly, but browsers are out of reach, so only max-age and renaming work there. Fingerprinted files (style.b3d716.css) and versioned keys (product:42:v8, with the version stored on the row) make old entries unreachable, and they simply expire.',
      ],
      quiz: {
        q: 'Two admins change product 42’s price within milliseconds. Each request updates PostgreSQL, then SETs its new price in Redis. Now the database says $25, the cache says $20, and it never corrects. What fixes this?',
        choices: [
          'Write Redis before PostgreSQL so the cache always holds the latest value',
          'Delete the key on write instead of setting it, since SETs can land out of order',
          'Raise PostgreSQL isolation to serializable so the two updates are ordered',
          'Enable Redis AOF persistence so the cache cannot lose the second write',
        ],
        answer: 1,
        why: 'PostgreSQL and Redis each apply the two writes in the order they arrive, and those orders can differ, so the systems disagree permanently with no error: DDIA’s dual-write race. A delete is order-insensitive, so whichever delete lands last, the next read loads $25. Writing Redis first has the same race, serializable isolation orders only the database writes, and persistence reorders nothing.',
      },
      refs: [
        { src: 'acing', ch: 4, sec: '4.11' },
        { src: 'ddia', ch: 11, sec: 'Keeping Systems in Sync' },
        { src: 'ddia', ch: 11, sec: 'Change Data Capture' },
        { src: 'xu1', ch: 1, sec: 'Considerations for using cache' },
      ],
    },
    {
      id: 'cache-stampede',
      title: 'Cache stampede and hot keys',
      difficulty: 'medium',
      meaning:
        'A stampede (thundering herd) is many concurrent requests missing the same popular key at once, after it expires or is evicted, and each recomputing it against the database; a hot key is a single key with so much traffic that it overloads the one cache node that owns it.',
      why: 'One expiry of a key read 10 K times/s with a 300 ms rebuild sends about 3,000 identical queries to the database before the first one finishes, turning a routine TTL into an outage. A hot key fails differently: one shard saturates while the rest of the cluster idles.',
      when: 'Keys that are both hot and expensive to rebuild: home-page feeds, celebrity profiles, trending lists, configuration blobs, aggregates over large tables. Also batches of keys written together with one TTL, and flash events (a live match, a sale) that focus traffic on a few keys.',
      example:
        'A trending-topics key is read 20 K times/s and takes 400 ms to rebuild, so an unprotected expiry sends about 8,000 identical queries before the first finishes. With a Redis lock (SET lock:trending <id> NX PX 2000), one request rebuilds while the others serve the previous value, which is kept 60 s past its soft expiry.',
      types: [
        'Single-flight / request coalescing (lock or lease)',
        'Stale-while-revalidate (soft and hard TTL)',
        'Probabilistic early refresh',
        'TTL jitter',
        'Cache warming and background refresh',
        'Hot-key replicas or an in-process L1 cache',
      ],
      tradeoffs:
        'Locks add a coordination path and make requests wait; serving stale values trades freshness for availability; early refresh and warming spend database work on keys that may not be read; key replicas multiply memory and turn one invalidation into N; an in-process L1 adds a second staleness window on every host.',
      phrase:
        'For hot keys I’d keep serving the stale value while one request holds a short lock and rebuilds it, jitter TTLs, and put the very hottest keys in a small in-process cache.',
      hook: 'One rebuilder, many stale readers.',
      tldr: 'Let exactly one request rebuild a hot key while everyone else waits or gets the stale copy.',
      details: [
        'Single-flight: the first miss takes a short lock or lease (Redis SET NX with an expiry, so a crashed holder cannot block forever) and recomputes; the others wait briefly and re-read the cache, or receive the stale value. Acing calls deduplicating identical misses request coalescing, and a shared caching service can do it for every client.',
        'Stale-while-revalidate: store a soft expiry inside the value and a longer hard TTL on the key. Past the soft expiry, readers still get the old value while one background refresh runs; HTTP caches do the same with the Cache-Control stale-while-revalidate directive.',
        'Probabilistic early refresh: each reader refreshes before expiry with a probability that rises as expiry nears and with how long the rebuild takes, so usually one request refreshes the key early and nobody sees a miss. Jitter (TTL ± 10%) handles the related case of many keys written at once expiring at once.',
        'Warming (Acing 4.12) preloads keys before traffic arrives, for example before a launch or after adding a cache node, but loads the backends, needs long TTLs to pay off and only helps the first readers. Acing’s rule: a request that misses the cache should still have a p99 under about 1 s.',
        'A hot key is a capacity problem: all its traffic lands on one shard. Replicate it under N suffixed keys (trending#0 … trending#7) and read a random copy, at the cost of N deletes per invalidation (DDIA’s key-suffix trick for hot partitions, applied to reads), or keep it in a per-host cache with a TTL of a few seconds.',
      ],
      quiz: {
        q: 'A homepage feed key is read 15 K times/s and takes 500 ms to rebuild. Each time its TTL expires, database CPU spikes and requests time out. Which change fixes the cause?',
        choices: [
          'Add random jitter to this key’s TTL so its expiries are spread out',
          'Add database read replicas so the burst of rebuild queries is absorbed',
          'Lengthen the TTL from 5 to 30 minutes so the spikes happen less often',
          'Let one request rebuild under a lock while the others get the stale copy',
        ],
        answer: 3,
        why: 'Each expiry starts about 7,500 identical rebuilds (15 K/s × 0.5 s); single-flight with stale serving turns them into one. Jitter spreads expiries across many keys, but this single key still expires at one moment for every reader; a longer TTL makes stampedes rarer, not smaller; and replicas pay for the duplicate work instead of removing it.',
      },
      refs: [
        { src: 'acing', ch: 4, sec: '4.9' },
        { src: 'acing', ch: 4, sec: '4.12' },
        { src: 'ddia', ch: 6, sec: 'Skewed Workloads and Relieving Hot Spots' },
      ],
    },
    {
      id: 'cdn',
      title: 'Content delivery networks',
      difficulty: 'easy',
      meaning:
        'A CDN is a network of geographically distributed edge servers that cache content close to users, so requests are served from a nearby point of presence instead of a distant origin. A pull CDN fetches from the origin on the first miss; a push CDN receives content you upload ahead of time.',
      why: 'Distance is latency: a round trip between California and the Netherlands costs about 150 ms before any work is done. Serving from the edge removes most of that, offloads bandwidth and requests from the origin, and gives the origin a buffer against traffic spikes and volumetric attacks.',
      when: 'Static and media content for a geographically spread audience: images, video segments, JS and CSS bundles, software downloads, and cacheable public API responses. Not for per-user private data unless the CDN supports signed URLs and the cache key separates users.',
      example:
        'Xu’s YouTube estimate: 5 M DAU × 5 videos × 0.3 GB × $0.02/GB ≈ $150 K per day of CDN transfer. Because views follow a long tail, Xu serves only popular videos from the CDN and the rest from the company’s own storage servers, and does not distribute region-specific videos to other regions.',
      types: [
        'Pull (origin-pull) CDN',
        'Push CDN (content uploaded ahead)',
        'Edge caching of public API responses',
        'Tiered caching with an origin shield',
        'Own CDN with ISP partnerships (Netflix)',
      ],
      tradeoffs:
        'You pay per GB transferred, so a CDN is poor value for rarely requested files. Acing lists the other costs: an extra DNS lookup and point of failure, vendor migrations that take months, countries that block some CDN IP ranges, your data held by a third party, and outages you cannot fix yourself, with your SLA now tied to the vendor’s.',
      phrase:
        'I’d serve images and video from a pull CDN with long TTLs on versioned URLs, keep long-tail content at the origin to save cost, and fall back to the origin if the CDN fails.',
      hook: 'Bring the bytes to the user.',
      tldr: 'Cache static and media bytes at edges near users; pay per GB and plan for the CDN failing.',
      details: [
        'Pull vs push: a pull CDN fetches from the origin on each edge’s first request and keeps the object for the TTL the origin sends (Xu’s workflow), which is simple but makes first requests slow and sends misses to the origin. A push CDN takes uploads in advance, so you control what sits at the edge but manage the uploads; it suits large, known files such as transcoded videos.',
        'Xu’s considerations: cost (transfer in and out is billed, so move rarely used assets off the CDN), cache expiry (too long serves stale content, too short reloads from the origin), fallback (clients must detect a CDN outage and fetch from the origin), and invalidation (vendor APIs or versioned URLs).',
        'Acing’s advantages: lower latency, which also helps search ranking; scalability and throughput you do not build yourself; bulk-discounted unit costs; and higher availability, since edges in many data centers can absorb a regional outage or a traffic spike.',
        'Acing’s cautionary example: a CDN converted images to WebP based on the User-Agent header, but some applications needed the original format. The setting was global, and routing images through a backend to bypass it threw away the CDN’s benefits, so configurability is a real selection criterion.',
        'An origin shield, a mid-tier cache between the edges and the origin, collapses misses from many edges into one origin request per object, protecting the origin when a new asset goes viral or after a mass purge.',
      ],
      quiz: {
        q: 'A video platform’s CDN bill dominates its costs. 10% of videos get 90% of views, and many videos are watched in only one country. Which change cuts cost most without hurting most viewers?',
        choices: [
          'Serve popular videos from the CDN and long-tail ones from origin storage',
          'Shorten CDN TTLs so edges keep fewer copies of each popular video',
          'Push every new video to every edge at publish time to avoid misses',
          'Raise CDN TTLs to a year so edges never fetch from the origin again',
        ],
        answer: 0,
        why: 'CDN pricing is per GB delivered, and under a long tail most of the catalog earns little from edge caching, so Xu keeps rarely watched videos on the company’s own storage servers and keeps regional videos in their region. TTL changes barely move the delivered bytes you pay for, and pushing every video everywhere pays to place the long tail at every edge.',
      },
      refs: [
        { src: 'xu1', ch: 1, sec: 'Considerations of using a CDN' },
        { src: 'acing', ch: 13, sec: '13.1' },
        { src: 'xu1', ch: 14, sec: 'Cost-saving optimization' },
        { src: 'xu1', ch: 1, sec: 'Content delivery network (CDN)' },
      ],
    },
    {
      id: 'cdn-invalidation',
      title: 'CDN invalidation and asset versioning',
      difficulty: 'medium',
      meaning:
        'Ways to stop edges and browsers from serving outdated content: give every changed asset a new URL (a content hash in the file name) so each version can be cached forever, purge objects through the CDN’s API, and set freshness rules with Cache-Control headers.',
      why: 'Once a file sits in hundreds of edges and millions of browsers, it cannot be updated in place. Without versioning, a deploy can pair new HTML with old JavaScript and break the page; without a purge plus access control, deleted private content stays reachable until its TTL ends.',
      when: 'Every deploy of web assets, any change to media served at a stable URL (avatars, product images), takedowns of deleted or illegal content, and incident response after a bad file has been cached.',
      example:
        'A build emits app.3f9c1a.js and style.b3d716.css served with Cache-Control: public, max-age=31536000, immutable, while index.html gets no-cache so browsers revalidate it with its ETag and usually receive a small 304. A deploy uploads the new hashed files first, then the HTML that references them; nothing is purged.',
      types: [
        'Fingerprinted (content-hashed) file names',
        'Version query parameter (image.png?v=2)',
        'Purge or invalidation API',
        'Cache-Control freshness directives',
        'Short-lived signed URLs',
      ],
      tradeoffs:
        'Versioned URLs need a build pipeline that rewrites every reference and keeps old files available for pages that still point at them. Purges propagate asynchronously across edges, may be rate-limited or billed per path, and trigger a burst of origin fetches. Short TTLs avoid both but raise origin load and latency.',
      phrase:
        'I’d give assets content-hashed names with a one-year immutable max-age, so deploys never need purges. For deleted private media I’d purge the edges and rely on short-lived signed URLs to end access.',
      hook: 'New content, new URL.',
      tldr: 'Version asset URLs so they can be cached forever; purge plus access control for anything that must disappear.',
      details: [
        'Fingerprinting (Acing 4.11.1) puts a content hash in the file name, so a changed file is a new object and the old copies are simply never requested again. Acing explains why it matters: HTML, CSS and JS depend on each other, and even equal max-ages cannot stop a browser from mixing old and new files fetched seconds apart during a deploy.',
        'Cache-Control directives: max-age sets freshness for all caches; s-maxage overrides it for shared caches such as CDNs; no-cache allows storing but requires revalidation before each use; no-store forbids storing; private restricts storage to the browser; immutable skips revalidation during the freshness lifetime; stale-while-revalidate lets a cache serve a stale copy briefly while it refetches.',
        'A version query string (image.png?v=2, Xu’s example) is a cheap alternative but works only if the CDN includes query strings in its cache key; hashed file names work everywhere and keep old and new files distinct at the origin.',
        'Purge APIs (Xu’s other option) remove an object from edges before its TTL ends, but they propagate asynchronously, can be rate-limited or billed per path, and a mass purge sends a wave of misses to the origin. Use them for incidents and takedowns, not for routine deploys.',
        'Deleting private content takes more than a purge: browsers may hold copies, and a signed URL already issued stays valid until it expires (Acing 13.3’s tokens carry an expiry). Issue short-lived signed URLs, make the origin refuse deleted objects, purge the edges, and mark personalized responses private or no-store so shared caches never hold them.',
      ],
      quiz: {
        q: 'After a deploy, some users get a broken page: the new index.html loads with an old app.js from cache. Assets use fixed file names with max-age=86400. What is the most robust fix?',
        choices: [
          'Purge app.js from the CDN as the final step of every deploy',
          'Give index.html and app.js the same max-age so they expire together',
          'Put a content hash in each asset’s file name and reference it from the HTML',
          'Lower the asset max-age to 60 seconds so caches pick up changes quickly',
        ],
        answer: 2,
        why: 'With fingerprinted names, new HTML references a file name that has never been cached, so it cannot pair with old JavaScript, and assets can be cached for a year. A purge cannot reach browser caches and races with the deploy; equal max-ages still mix versions because files are fetched at different moments, as Acing notes; and a 60 s TTL only shortens the breakage while raising origin load.',
      },
      refs: [
        { src: 'acing', ch: 4, sec: '4.11' },
        { src: 'acing', ch: 13, sec: '13.7' },
        { src: 'xu1', ch: 1, sec: 'Considerations of using a CDN' },
        { src: 'acing', ch: 13, sec: '13.3' },
      ],
    },
  ],
};
