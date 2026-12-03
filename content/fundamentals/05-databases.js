/** Module 05 — Databases & Storage. Data models, storage engines, indexes and encodings chosen from access patterns, and schema changes without downtime. */
export default {
  id: 'databases',
  title: 'Databases & Storage',
  summary: 'Pick data models and storage engines from access patterns, index for the hot queries, and evolve schemas without downtime.',
  cards: [
    {
      id: 'sql-vs-nosql',
      title: 'Relational vs NoSQL data models',
      difficulty: 'medium',
      meaning:
        'The relational model stores data as tables of rows linked by keys and resolves relationships with joins at query time; NoSQL covers non-relational models (document, key-value, wide-column and graph) that give up general joins and often multi-row transactions in exchange for locality, flexible schemas or simpler horizontal scaling.',
      why: 'The data model decides which queries are natural and which turn into application code. DDIA’s rule is to follow the shape of the relationships: self-contained, tree-shaped records suit documents, many-to-many data suits relational joins, and highly interconnected data suits graphs.',
      when: 'The data-model step of every design, after listing the top queries. Choose NoSQL for a concrete access pattern: very low-latency lookups by key (key-value), whole-document reads (document), huge write-heavy datasets read by partition (wide-column), deep traversals (graph). Size alone is not a reason.',
      example:
        'A marketplace keeps orders and payments in PostgreSQL for multi-row transactions and foreign keys; product listings as JSON documents, because a TV and a T-shirt share few attributes; carts in DynamoDB keyed by user_id for single-digit-millisecond lookups; and a “bought together” graph, rebuilt nightly from orders, for recommendations.',
      types: [
        'Relational (PostgreSQL, MySQL)',
        'Document (MongoDB, CouchDB)',
        'Key-value (Redis, DynamoDB)',
        'Wide-column (Cassandra, HBase, Bigtable)',
        'Graph (Neo4j, Amazon Neptune)',
      ],
      tradeoffs:
        'Documents give locality and schema flexibility but make many-to-many relationships expensive: joins move into application code or data is duplicated. Relational schemas need migrations, and joins get harder once data is sharded. Most NoSQL stores serve only the access paths you designed for, so a new query can mean a new table or index.',
      phrase:
        'I’d keep orders in PostgreSQL because they need transactions and joins, and the catalog in a document store because it is read whole with per-category attributes: access pattern, not scale, decides.',
      hook: 'Relationships pick the model, not scale.',
      tldr: 'Pick the model whose natural queries match your top access patterns; size alone is not a reason.',
      details: [
        'DDIA’s comparison: documents win on schema flexibility, locality and closeness to application objects for one-to-many trees, such as a résumé with positions and education; relational wins on joins and many-to-one or many-to-many relationships. Data tends to grow more interconnected as features are added, as when plain-text company names become company entities.',
        'Schema-on-read vs schema-on-write: a document store lets old and new shapes coexist while code handles both; a relational database enforces one schema and changes it with ALTER TABLE. Neither is truly schemaless, because the reading code still assumes a structure.',
        'Locality helps only when you read most of a document at once: the database loads the whole document even for one field and usually rewrites it on update, so DDIA advises keeping documents small. Relational systems can offer locality too (Spanner’s interleaved tables), and column families in Bigtable, Cassandra and HBase serve the same purpose.',
        'Xu’s list of when non-relational stores may be right: super-low latency, unstructured or non-relational data, data that is only serialized and deserialized, or a massive amount of data; otherwise relational is the default. Either way, name the access pattern that breaks the relational option.',
        'Graph models fit variable-depth traversals such as friends of friends, location hierarchies and fraud rings. DDIA shows one query that takes 4 lines in Cypher and 29 in recursive SQL, because SQL wants the number of joins fixed in advance.',
      ],
      quiz: {
        q: 'A professional network stores each profile as one JSON document. A new feature turns company names into company pages with logos and lets users endorse each other. What does this mean for the data model?',
        choices: [
          'Nothing changes, since each profile is still read as one document',
          'It adds many-to-one and many-to-many links that need references and joins',
          'All profile data must move to a graph database to model the new links',
          'Profiles must now be sharded because cross-document references grow',
        ],
        answer: 1,
        why: 'Company pages are many-to-one (many people, one company) and endorsements are many-to-many, so profiles must hold references resolved by joins or follow-up queries: where documents get awkward and relational models are comfortable. A profile is no longer self-contained, a graph database is one option rather than a requirement, and sharding addresses volume, not relationships.',
      },
      refs: [
        { src: 'ddia', ch: 2, sec: 'Relational Versus Document Databases Today' },
        { src: 'ddia', ch: 2, sec: 'Many-to-One and Many-to-Many Relationships' },
        { src: 'xu1', ch: 1, sec: 'Which databases to use?' },
        { src: 'ddia', ch: 2, sec: 'Graph Queries in SQL' },
      ],
    },
    {
      id: 'data-modeling',
      title: 'Data modeling around access patterns',
      difficulty: 'medium',
      meaning:
        'Designing the schema from the queries it must serve: list entities and relationships, rank the top reads and writes by rate and latency target, then choose primary keys, partition and sort keys and indexes so each hot query reads one partition and one contiguous range.',
      why: 'A schema that mirrors the domain but ignores the hot queries ends up scanning, joining across shards or hammering one partition. In key-value and wide-column stores the partition and sort keys are the only efficient access paths, so a query you did not design for may need a new table.',
      when: 'The data-model step of every design, right after the API. Revisit it whenever a feature adds a query, a partition grows without bound, or one key draws most of the traffic.',
      example:
        'Chat history: the hot query is “latest 50 messages in channel C”. Partition key (channel_id, month) with sort key message_id descending makes it one read of one contiguous slice, and the month bucket stops a busy channel’s partition from growing forever. The rarer “messages by user U” query gets its own table keyed by user_id, fed from the same write events.',
      types: [
        'Entity–relationship model (domain first)',
        'Query-first model (one table per access pattern)',
        'Partition key plus sort (clustering) key',
        'Bucketed composite keys (channel_id + month)',
        'Per-service ownership of tables',
      ],
      tradeoffs:
        'Query-first schemas make known queries cheap and new ones expensive: each new access pattern may need another table or index plus a backfill. Copying data into several query tables multiplies writes and needs a way to keep the copies in sync. Coarse partitions risk hot spots; fine ones scatter related reads.',
      phrase:
        'Before picking a database I’ll list the top queries with their rates; for “latest messages in a channel” I’d partition by channel and month and sort by message ID.',
      hook: 'Queries first, tables second.',
      tldr: 'Rank the hot queries first, then choose keys so each one reads a single partition range.',
      details: [
        'Acing’s starting point: map each API request and response body to a table, merging the GET and POST or PUT bodies of the same path, then refine for the hot queries. Write the queries down with their rates; a schema cannot be judged without them.',
        'A partition key spreads data and load; a sort (clustering) key orders rows within a partition. DDIA’s Cassandra example: with primary key (user_id, update_timestamp), one user’s updates sit sorted in one partition, so a time-range read for that user is one sequential scan, while a range query over user_id itself is impossible.',
        'Pick partition keys with many distinct values and even traffic, and bound growth with a time bucket. Keys such as country or status concentrate load, and even a good key can go hot for one celebrity: DDIA’s fix of appending a random two-digit suffix spreads writes over 100 keys but makes every read merge them.',
        'Give each service its own tables. Acing’s costs of a shared database: services’ queries contend (one large UPDATE can lock a table), one team’s migration breaks another’s code, and everyone is stuck with one technology. In its example a Metrics service reading the Orders tables blocks the Orders team from archiving old orders or moving to Cassandra.',
        'Model concurrent edits explicitly. Acing locks a shared configuration with a conditional update (UPDATE … SET unix_locked = :now WHERE config_id = :id AND unix_locked = :seen): if another user changed the row first, no row matches, and the second editor is told to wait.',
      ],
      quiz: {
        q: 'Orders live in DynamoDB with partition key restaurant_id. The hottest query is “a customer’s last 20 orders”, and three restaurant chains take 40% of all orders. What should change?',
        choices: [
          'Partition by customer_id with order time as the sort key',
          'Keep restaurant_id and filter each partition by customer on read',
          'Raise provisioned capacity so the customer query can scan the table',
          'Add a cache in front of the table so repeated scans become cheap',
        ],
        answer: 0,
        why: 'Keying by customer_id makes the hottest query a single-partition read of the newest 20 items and spreads writes across millions of customers instead of three hot chains. Filtering inside restaurant partitions still reads them in full, extra capacity pays for scans instead of removing them, and caching scan results hides the problem only until the cache misses.',
      },
      refs: [
        { src: 'acing', ch: 2, sec: '2.4' },
        { src: 'ddia', ch: 6, sec: 'Partitioning by Hash of Key' },
        { src: 'ddia', ch: 6, sec: 'Skewed Workloads and Relieving Hot Spots' },
      ],
    },
    {
      id: 'normalization-denormalization',
      title: 'Normalization vs denormalization',
      difficulty: 'medium',
      meaning:
        'Normalization stores each fact once and refers to it by ID; denormalization deliberately copies data (names, counts, whole related records) into the rows that are read together, so hot reads skip joins at the cost of updating every copy when the fact changes.',
      why: 'Joins on hot paths are slow and, once data is sharded, may not be possible within one query, so read-heavy systems copy data into the shape each query needs. Normalized data remains the safer source of truth: one place to update and no copies drifting apart.',
      when: 'Normalize the system of record by default (users, orders, inventory). Denormalize for a measured hot read: a feed that would join posts, authors and counts on every request, a page assembled from five tables, or a query that would cross shards, which is Xu’s workaround for joins after sharding.',
      example:
        'A feed shows each post with its author’s name and avatar. Normalized, every page view joins posts to users. Denormalized, each post row carries author_name and avatar_url, so the read is one query; when a user renames themselves, a background job rewrites their 4,000 posts, and readers see the old name for a few seconds.',
      types: [
        'Normalized schema (IDs and foreign keys)',
        'Duplicated columns (author name on each post)',
        'Precomputed counters and aggregates',
        'Materialized views and read models',
        'Embedded documents (one-to-many inside the parent)',
      ],
      tradeoffs:
        'Denormalization buys single-query reads and costs write amplification (one change updates many rows), more storage, windows in which copies disagree, and the code or pipeline that repairs them. Normalization costs joins on every read, which slow down as data grows and get harder after sharding.',
      phrase:
        'I’d keep users and posts normalized as the source of truth and copy author name and avatar into the feed read model asynchronously, accepting seconds of staleness after a rename.',
      hook: 'One truth, many read copies.',
      tldr: 'Keep one normalized source of truth; denormalize derived copies for hot reads and own their updates.',
      details: [
        'DDIA frames it as IDs versus duplicated strings: storing region_id instead of “Greater Seattle Area” keeps the human-readable value in one place, so a rename is one update and spelling stays consistent. Storing the text in every record duplicates it, and every copy must change when it changes.',
        'Acing 4.7 lists normalization’s benefits (no inconsistent duplicates, faster single-table writes, smaller tables, fewer indexes, joining only what you need) and its costs (joins are slower than single-table queries, and most queries need them), which is why denormalizing to avoid joins comes up so often in interviews.',
        'Treat denormalized data as derived: the normalized tables are the source of truth, and the copies (read models, counters, search documents) can be rebuilt from them. Update the copies from a change stream rather than with dual writes, so a failed update can be replayed instead of leaving a permanent mismatch.',
        'Estimate the fan-out before copying: an author’s name on posts is cheap to update for 4,000 posts and expensive for 4 million, and copying fields that change often (follower counts) multiplies write load far more than copying stable ones (display names).',
        'Document databases denormalize by default: one-to-many data nests inside the parent, but many-to-one references such as companies and regions must be duplicated or joined in application code. DDIA notes that IMS, the hierarchical database of the 1970s, forced the same choice.',
      ],
      quiz: {
        q: 'A product listing page joins five tables on every view at 30 K views/s, and product details change a few times a day. Which approach fits best?',
        choices: [
          'Denormalize all five tables into one wide table and drop the originals',
          'Keep the five-way join and add indexes, since copies always drift',
          'Store a denormalized listing per product, rebuilt when a source row changes',
          'Shard all five tables by product_id so each join runs on one shard',
        ],
        answer: 2,
        why: 'At 30 K reads/s and a few changes a day, a precomputed listing moves the work from every read to rare writes, and the normalized tables stay the source of truth it is rebuilt from. Dropping the originals leaves nothing authoritative to repair copies from; indexes speed each join but still run five per view; and sharding by product does not remove the joins.',
      },
      refs: [
        { src: 'ddia', ch: 2, sec: 'Many-to-One and Many-to-Many Relationships' },
        { src: 'acing', ch: 4, sec: '4.7' },
        { src: 'xu1', ch: 1, sec: 'Database scaling' },
        { src: 'ddia', ch: 2, sec: 'Are Document Databases Repeating History?' },
      ],
    },
    {
      id: 'indexing',
      title: 'Indexes',
      difficulty: 'medium',
      meaning:
        'An index is an extra structure derived from the table that finds rows by key without scanning: the primary index on each row’s key, and secondary indexes on other columns, usually B-trees that map each value to its matching rows.',
      why: 'Without an index a lookup reads every row, so doubling the table doubles the query time. Every index, though, must be updated on each write, which is why databases make you choose indexes from your query patterns instead of indexing everything (DDIA).',
      when: 'For every query on the critical path that filters, joins or sorts with ORDER BY … LIMIT on a large table. Symptoms: a slow-query log full of sequential scans, p99 latency that grows with table size, CPU spent filtering rows that are then thrown away.',
      example:
        'orders has 500 M rows, and the hot query is SELECT id, total, created_at FROM orders WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT 20. An index on (user_id, status, created_at) INCLUDE (id, total) answers it by seeking to one user’s range and reading 20 entries, without touching the table.',
      types: [
        'Primary or clustered index',
        'Secondary index',
        'Composite (concatenated) index',
        'Covering index (included columns)',
        'Specialized: full-text, geospatial, bitmap',
      ],
      tradeoffs:
        'Each index adds a write per insert and per update of an indexed column, costs disk and buffer-pool memory, and takes time to build on a large table. Unused or overlapping indexes are pure cost, and a covering index duplicates column data that must stay transactionally consistent with the table.',
      phrase:
        'The critical query filters by user and status and sorts by time, so I’d add one composite index on user_id, status, created_at rather than separate indexes per column.',
      hook: 'Index the hot query, pay on writes.',
      tldr: 'Index exactly what the critical reads filter and sort on; every index taxes every write.',
      details: [
        'The leftmost-prefix rule: a composite index is sorted like a phone book by (last name, first name), so it serves queries on its leading columns (last name, or last and first name) but not on first name alone. Put equality columns first and the range or sort column last; a range on an early column stops later columns from narrowing the seek.',
        'Clustered vs heap: InnoDB stores each row inside its primary-key B-tree (a clustered index), and secondary indexes hold the primary key, so a secondary lookup traverses two trees; PostgreSQL keeps rows in a heap file that every index points into. Random primary keys such as UUIDv4 scatter InnoDB inserts across pages, so prefer roughly sequential keys.',
        'A covering index stores extra columns so a query is answered from the index alone. DDIA’s caveat applies to clustered and covering indexes alike: duplicated data speeds reads but costs storage and write overhead, and the database must keep the copies transactionally consistent.',
        'Secondary indexes are where write amplification hides: a table with six secondary indexes updates seven structures per insert. Audit for unused and redundant indexes (one on (a) is redundant next to one on (a, b)) before buying hardware.',
        'Not every index is a B-tree: full-text search uses inverted indexes, geospatial search uses R-trees (PostGIS) or space-filling curves, and a one-dimensional index cannot efficiently answer a two-dimensional range such as latitude and longitude together.',
      ],
      quiz: {
        q: 'A multi-tenant events table (2 B rows, 50 K tenants) has one composite index on (tenant_id, created_at). Which query gets the least help from that index?',
        choices: [
          'WHERE tenant_id = 7 ORDER BY created_at DESC LIMIT 50',
          'WHERE tenant_id = 7 AND created_at > :since',
          'WHERE created_at > :since AND event_type = :type',
          'WHERE tenant_id IN (7, 9) AND created_at > :since',
        ],
        answer: 2,
        why: 'The index is ordered by tenant_id first, so one time range is scattered across all 50 K tenants’ sections; with no condition on the leading column the database must scan, or at best (engines with skip scan) seek once per tenant. The others fix tenant_id and read a contiguous created_at range, and the tempting IN list simply runs one range seek per listed tenant.',
      },
      refs: [
        { src: 'ddia', ch: 3, sec: 'Other Indexing Structures' },
        { src: 'ddia', ch: 3, sec: 'Data Structures That Power Your Database' },
        { src: 'ddia', ch: 3, sec: 'B-Trees' },
      ],
    },
    {
      id: 'storage-engines',
      title: 'Storage engines: B-trees vs LSM-trees',
      difficulty: 'hard',
      meaning:
        'The two dominant on-disk index designs. A B-tree keeps sorted keys in fixed-size pages and updates them in place, protected by a write-ahead log; a log-structured merge-tree (LSM-tree) buffers writes in a sorted in-memory memtable, flushes them as immutable sorted files (SSTables) and merges those files in the background (compaction).',
      why: 'The engine decides how a database behaves under load: write throughput, read latency and its predictability, disk usage and SSD wear. Picking a store for a write-heavy event log or a read-heavy catalog is largely picking between these two designs.',
      when: 'When choosing or tuning a datastore: write-heavy, append-mostly workloads (metrics, events, messages, IoT) lean LSM (Cassandra, HBase, RocksDB); read-heavy transactional workloads lean B-tree (PostgreSQL, MySQL InnoDB). Also when diagnosing p99 spikes during compaction or disks filling with unmerged SSTables.',
      example:
        'Xu Vol. 2’s object store needs a table on each data node mapping object ID to file name, offset and size. RocksDB, being SSTable-based, is fast for writes but slower for reads; a B+ tree relational engine is the reverse. The mapping is written once and read many times, so the design picks SQLite on each node.',
      types: [
        'B-tree / B+ tree (PostgreSQL, MySQL InnoDB)',
        'LSM-tree (Cassandra, HBase, RocksDB, LevelDB)',
        'Hash index over an append-only log (Bitcask)',
        'Size-tiered compaction',
        'Leveled compaction',
        'Copy-on-write B-tree (LMDB)',
      ],
      tradeoffs:
        'LSM-trees buy high write throughput and compact files at the price of background compaction, which competes for disk bandwidth, can spike tail latency and must keep up with writes, and of reads that may check several files. B-trees buy predictable reads and one location per key at the price of a log write plus a page write for every change and partly empty, fragmented pages.',
      phrase:
        'With 90% append-only writes I’d pick an LSM-based store such as Cassandra, and I’d monitor compaction backlog and p99 read latency, because compaction is where LSM engines hurt.',
      hook: 'Append and merge, or update in place.',
      tldr: 'LSM-trees turn random writes into sequential ones; B-trees give each key one home and steadier reads.',
      details: [
        'LSM write path (DDIA, and Xu’s Cassandra-style key-value store): append to a commit log for durability, insert into the memtable, flush it as an SSTable once it reaches a few megabytes, and compact SSTables in the background, dropping overwritten values and tombstones. Reads check the memtable, then SSTables from newest to oldest, using a sparse in-memory index and a Bloom filter per file.',
        'B-tree mechanics: pages of 4 KB in DDIA’s description (InnoDB defaults to 16 KB, PostgreSQL to 8 KB), a branching factor of several hundred, and O(log n) depth: four levels of 4 KB pages with a branching factor of 500 can hold 256 TB. Each change goes to the write-ahead log first, so a crash mid-split cannot corrupt the tree.',
        'Write amplification: a B-tree writes each change at least twice (log and page) and rewrites a whole page for a few changed bytes, while an LSM-tree rewrites data during every compaction. LSM engines usually still sustain more writes because they write sequentially and their files compress better, without page fragmentation.',
        'LSM risks: compaction shares disk bandwidth with foreground traffic, so p99 latency can spike, and if compaction falls behind a high write rate, unmerged SSTables pile up until reads slow down and the disk fills. DDIA notes that engines typically do not throttle incoming writes when this happens, so it needs explicit monitoring.',
        'Compaction strategies: size-tiered merges newer, smaller SSTables into larger ones (HBase); leveled splits the key range into smaller files arranged in levels, compacting incrementally with less disk (LevelDB, RocksDB); Cassandra supports both. On the B-tree side, each key lives in exactly one place, which is why range locks for transactions attach naturally to it.',
      ],
      quiz: {
        q: 'A Cassandra cluster ingesting 150 K writes/s shows SSTable counts per node rising, read latency climbing and free disk shrinking, while write latency stays flat. What is happening?',
        choices: [
          'Compaction cannot keep up with writes, so unmerged SSTables accumulate',
          'The memtable is too large, so writes are now blocked on page splits',
          'Bloom filters have filled up, so every read must scan every SSTable',
          'The commit log is fragmented, so each read must replay recent writes',
        ],
        answer: 0,
        why: 'Flat write latency with growing SSTable counts, slower reads and shrinking disk is compaction falling behind: writes keep landing as new files that never merge, so reads check more files and space is never reclaimed, and the engine does not throttle writes to protect itself. Page splits are a B-tree mechanism, each SSTable’s Bloom filter is sized when the file is written, and reads never replay the commit log.',
      },
      refs: [
        { src: 'ddia', ch: 3, sec: 'Comparing B-Trees and LSM-Trees' },
        { src: 'ddia', ch: 3, sec: 'SSTables and LSM-Trees' },
        { src: 'ddia', ch: 3, sec: 'B-Trees' },
        { src: 'xu2', ch: 9, sec: 'Object lookup' },
      ],
    },
    {
      id: 'bloom-filters',
      title: 'Bloom filters',
      difficulty: 'medium',
      meaning:
        'A Bloom filter is a compact probabilistic set: a bit array plus k hash functions. Adding a key sets k bits; a lookup that finds any of them 0 proves the key is absent, while all 1s means it is only probably present.',
      why: 'It answers “is this key absent?” from memory at about a byte per key, so a system can skip disk reads, database queries or network calls for keys that do not exist. That is the expensive case for LSM-trees, which otherwise check every SSTable before concluding a key is missing.',
      when: 'In front of an expensive lookup where many probes are for absent keys and a rare false “maybe” is acceptable: SSTable reads, a crawler’s “URL seen?” check, short-URL collision checks, username availability pre-checks, and screening requests for nonexistent IDs before they reach the cache or database.',
      example:
        'A crawler tracks 1 B seen URLs. A hash set of 100-byte URLs needs about 100 GB; a Bloom filter at 10 bits per URL needs about 1.25 GB for roughly a 1% false-positive rate. The cost: about 1% of new URLs are wrongly judged already seen and skipped, which a crawler can accept.',
      types: [
        'Standard Bloom filter (bit array, k hashes)',
        'Counting Bloom filter (counters, supports delete)',
        'Per-SSTable filters in LSM engines',
        'Cuckoo filter (an alternative that supports delete)',
      ],
      tradeoffs:
        'Memory and false positives trade against each other, and the filter must be sized for its final key count: overfill it and the false-positive rate climbs. A standard filter cannot delete keys, list its members or store values, so it complements the real store rather than replacing it.',
      phrase:
        'I’d put a Bloom filter in front of the database: a “no” is definitive, so nearly all lookups for missing keys skip the disk, and only “maybe” answers pay for a real lookup.',
      hook: 'No means no; yes means maybe.',
      tldr: 'A few bits per key prove a key is absent and only suggest it is present.',
      details: [
        'Sizing is a standard result: with n keys in m bits, the best number of hash functions is about 0.7 × m/n, and the false-positive rate is then about 0.62^(m/n). Ten bits per key (k ≈ 7) gives roughly 1%, and each extra ~4.8 bits per key cuts the rate about tenfold.',
        'There are no false negatives because set bits are never cleared; false positives happen when other keys have set all k bits. Clearing bits to delete would break other keys, so deletes need a counting variant (a small counter per slot, several times the memory) or periodic rebuilding.',
        'LSM-trees avoid the delete problem: each SSTable is immutable, so its filter is built once at flush or compaction and discarded with the file. DDIA uses filters to avoid reading every segment for nonexistent keys, and Xu’s key-value store read path checks them to find which SSTables might hold a key.',
        'Xu Vol. 1 uses Bloom filters twice more: in the URL shortener, to avoid a database query for every candidate short code during collision resolution, and in the web crawler, as the “URL Seen?” component. In both, a false positive costs little: an extra lookup, or one page not crawled.',
        'Decide what a false positive costs before using one. A crawler skipping 1% of new pages is fine; telling 1% of users that a free username is taken is not, so the “maybe” path must fall through to the authoritative store.',
      ],
      quiz: {
        q: 'A signup form checks username availability against 200 M accounts within 20 ms, and a teammate proposes a Bloom filter. How should it be used?',
        choices: [
          'Treat “maybe present” as taken, since false positives are under 1%',
          'Treat “absent” as needing a database check, since false negatives occur',
          'Clear the key’s bits when an account is deleted so its name frees up',
          'Treat “absent” as available and confirm “maybe present” in the database',
        ],
        answer: 3,
        why: 'A Bloom filter never says “absent” for a key it holds, so “absent” can skip the database, while “maybe present” must be confirmed, because about 1% of free names also come back “maybe” at typical sizing. Rejecting on “maybe” wrongly refuses those names; false negatives do not exist; and clearing bits can unset bits shared with other names, creating false negatives.',
      },
      refs: [
        { src: 'ddia', ch: 3, sec: 'SSTables and LSM-Trees' },
        { src: 'xu1', ch: 6, sec: 'Read path' },
        { src: 'xu1', ch: 9, sec: 'URL Seen?' },
        { src: 'xu1', ch: 8, sec: 'Hash + collision resolution' },
      ],
    },
    {
      id: 'oltp-vs-olap',
      title: 'OLTP vs OLAP and column storage',
      difficulty: 'medium',
      meaning:
        'OLTP (online transaction processing) serves many small, low-latency reads and writes of current state by key; OLAP (online analytic processing) runs fewer queries that scan and aggregate millions of rows of history. Analytics usually runs in a separate data warehouse, loaded by ETL and often stored column by column.',
      why: 'The access patterns conflict: a scan-heavy report on the production database competes with checkout for I/O, and row-oriented storage reads every column of every row it touches even when the query needs three. Separate systems let each use the layout that suits it.',
      when: 'Dashboards, reporting, ad hoc business questions and feature extraction over months of data, or as soon as analysts’ queries slow user-facing traffic. User-facing lookups by key stay on the OLTP side.',
      example:
        'A retailer’s fact_sales table has 10 B rows and over 100 columns, and “revenue per store per weekday in 2025” needs 4 of them. A row store reads every column of each row it touches; a column store reads only those 4 compressed column files. A nightly ETL, or a CDC stream, keeps the warehouse hours or minutes behind production.',
      types: [
        'Row-oriented OLTP database',
        'Data warehouse (star or snowflake schema)',
        'Column-oriented storage (Parquet, Redshift, BigQuery)',
        'Batch ETL or streaming CDC ingestion',
        'Materialized aggregates and data cubes',
      ],
      tradeoffs:
        'A warehouse is one more system to run, pay for and keep in sync, and its data lags by the load interval. Column stores make scans cheap but single-row inserts and updates expensive, so they load in batches; precomputed cubes are fast but cannot answer questions about dimensions they left out.',
      phrase:
        'I’d keep reporting off the production database: stream order changes through CDC into a columnar warehouse with a star schema, accepting minutes of lag so heavy scans never compete with checkout.',
      hook: 'Users write rows; analysts read columns.',
      tldr: 'Serve users from a row store by key; answer analysts from a columnar warehouse fed by ETL or CDC.',
      details: [
        'DDIA’s contrast: OLTP fetches a few records by key, writes randomly with low latency from user input, holds current state and spans gigabytes to terabytes; OLAP aggregates over many records, loads by bulk import or event stream, holds the history of events and spans terabytes to petabytes. OLTP is usually limited by disk seeks, OLAP by disk bandwidth.',
        'ETL extracts data from each OLTP system (by periodic dump or a continuous stream of changes), transforms it into an analysis-friendly schema and loads it into the warehouse, so analysts can run expensive queries without touching production. Large companies may combine dozens of OLTP sources this way.',
        'Star schema: a central fact table holds one row per event (a sale, a click) with measures and foreign keys to dimension tables describing who, what, where and when; a snowflake schema normalizes the dimensions further. Fact tables often exceed 100 columns, while a typical query touches 4 or 5.',
        'Column storage keeps each column in its own file with rows in the same order, so a query reads only the columns it uses. Columns compress well: a column with few distinct values becomes one bitmap per value, run-length encoded when sparse. Because compressed files cannot be updated in place, writes are buffered in memory and merged in bulk, an LSM-like approach DDIA attributes to Vertica.',
        'Materialized aggregates precompute common totals: a data cube stores sums for each combination of dimensions (date × product × store), so “sales per store yesterday” is a lookup instead of a scan. DDIA’s caveat: a cube cannot answer questions about attributes it did not keep, such as the share of sales above $100, so warehouses keep raw facts too.',
      ],
      quiz: {
        q: 'Analysts want ad hoc revenue reports over three years of orders (5 B rows, 120 columns), each aggregating 3–5 columns. A teammate proposes copying orders into Cassandra “because it is a column store”. What is the better plan?',
        choices: [
          'Use Cassandra, since column families read only the requested columns',
          'Load a columnar warehouse via ETL or CDC; Cassandra stores rows together',
          'Run the reports on a read replica of the production orders database',
          'Precompute a data cube for each report and delete the raw order rows',
        ],
        answer: 1,
        why: 'Ad hoc scans over billions of rows that touch a few columns are what columnar warehouses are built for, and ETL or CDC keeps them off production. Cassandra’s column families store a row’s columns together without column compression, which is why DDIA calls the model mostly row-oriented. A replica still reads full rows, and cubes alone cannot answer new questions once the raw facts are gone.',
      },
      refs: [
        { src: 'ddia', ch: 3, sec: 'Transaction Processing or Analytics?' },
        { src: 'ddia', ch: 3, sec: 'Column-Oriented Storage' },
        { src: 'ddia', ch: 3, sec: 'Stars and Snowflakes: Schemas for Analytics' },
        { src: 'ddia', ch: 3, sec: 'Aggregation: Data Cubes and Materialized Views' },
      ],
    },
    {
      id: 'object-storage',
      title: 'Object, block and file storage',
      difficulty: 'medium',
      meaning:
        'Block storage exposes raw fixed-size blocks as a volume; file storage layers a hierarchical file system on top and shares it over NFS or SMB; object storage keeps immutable objects (bytes plus metadata) in a flat namespace of buckets and keys behind an HTTP API, trading latency for durability, scale and low cost.',
      why: 'Large binary data such as photos, video, backups and logs bloats a database, slows its replication and backups, and has to be streamed through application hosts. Object storage holds it cheaply at nearly unlimited scale while a database keeps the small, queryable metadata.',
      when: 'Block for databases and VM disks that need low latency and in-place updates; file for shared directories that many servers mount; object for user uploads, media, static assets, backups, data-lake files and anything written once and read many times.',
      example:
        'A photo app stores 50 M uploads a day at 2 MB each, about 100 TB a day, in S3 under keys like photos/{user_id}/{uuid}.jpg. A PostgreSQL row per photo holds owner, key, size, checksum and ACL; clients upload directly to S3 through presigned URLs, and a CDN in front of the bucket serves reads.',
      types: [
        'Block storage (EBS, local SSD; iSCSI, Fibre Channel)',
        'File storage (NFS, SMB/CIFS, Amazon EFS)',
        'Object storage (S3, Google Cloud Storage, Azure Blob Storage)',
        'Versioned buckets with delete markers',
        'Multipart upload for large objects',
      ],
      tradeoffs:
        'Object storage is slower per request than block or file storage, allows no in-place edits (an object is replaced whole), offers no joins or rich queries, and bills per request and per GB transferred. Splitting bytes from metadata creates two systems that can disagree, so uploads and deletes need an ordering and a cleanup job.',
      phrase:
        'I’d keep the photo bytes in object storage and only metadata in the database, upload through presigned URLs so bytes skip our servers, and serve reads through a CDN.',
      hook: 'Bytes in buckets, facts in tables.',
      tldr: 'Blobs go to object storage; the metadata that describes and finds them goes to a database.',
      details: [
        'Xu Vol. 2’s comparison: block storage is mutable, high-cost and the fastest, reached over SAS, iSCSI or Fibre Channel; file storage is mutable and medium-to-high cost, reached over NFS or SMB; object storage is immutable (versioning yes, in-place updates no), low-cost and slower, reached through a RESTful API, and scales furthest.',
        'Durability comes from redundancy: Xu estimates that three replicas give about six nines with 200% storage overhead, while (8+4) erasure coding reaches about eleven nines with 50% overhead but must read from at least 8 nodes and compute parity on writes. S3’s Standard-IA class is designed for 99.999999999% durability and 99.9% availability.',
        'Xu’s vocabulary: a bucket is a logical container created before any upload, and an object is a payload of bytes plus name-value metadata. Store the two separately, as a file system separates inodes from disk blocks: the data store holds immutable bytes, the metadata store holds bucket, name, version and location, and each scales independently.',
        'Versioning never overwrites: each upload adds a metadata row with a new version ID, the newest version is current, and a delete inserts a delete marker, so reads return 404 while older versions stay recoverable until a lifecycle rule or garbage collection removes them.',
        'Acing 4.2 cites a 2006 Microsoft study: objects under 256 KB do best in a database, objects over 1 MB in a file or object store. Large blobs in rows are loaded entirely into memory, slow replication to followers, and force downloads through the backend (Acing 7.6).',
      ],
      quiz: {
        q: 'A video platform stores uploads in MySQL BLOB columns. Replication lag spikes after uploads, backups take 30 hours, and web hosts run out of memory streaming videos. What is the right redesign?',
        choices: [
          'Move the BLOB columns to a separate MySQL table on faster disks',
          'Shard MySQL by video ID so each shard stores fewer of the BLOBs',
          'Move the videos into a document database built for large values',
          'Put videos in object storage and keep the metadata rows in MySQL',
        ],
        answer: 3,
        why: 'Every symptom comes from large blobs living in the database: they flow through replication and backups, and serving them streams bytes through application hosts. Object storage holds the bytes durably and cheaply and serves them directly or via a CDN, while MySQL keeps the small metadata it queries well. A separate table or more shards keeps blobs on the replication and backup path, and a document store has the same problem.',
      },
      refs: [
        { src: 'xu2', ch: 9, sec: 'Storage System 101' },
        { src: 'xu2', ch: 9, sec: 'Durability' },
        { src: 'xu2', ch: 9, sec: 'Object versioning' },
        { src: 'acing', ch: 4, sec: '4.2' },
      ],
    },
    {
      id: 'encoding-schema-evolution',
      title: 'Encoding formats and schema evolution',
      difficulty: 'medium',
      meaning:
        'Encoding turns in-memory objects into bytes for storage or the network (JSON, Protocol Buffers, Thrift, Avro); schema evolution changes that format over time while old and new code keep reading each other’s data, which needs backward compatibility (new code reads old data) and forward compatibility (old code reads new data).',
      why: 'During a rolling upgrade old and new versions run side by side, mobile clients update on their own schedule, and stored data outlives the code that wrote it. Without compatibility in both directions, a deploy corrupts records or crashes the old version that is still serving traffic.',
      when: 'Every service-to-service API, event schema on a message bus, and record format in a database or data lake that will change after launch, which is all of them. Choose the format and its compatibility rules before the first deploy; changing them later is a migration.',
      example:
        'An order event in Protocol Buffers gains optional string coupon_code = 7. Old consumers skip tag 7 (forward compatible); new consumers reading old events see it unset (backward compatible). When a field is later removed, its tag is marked reserved, so no future field can reuse it and misread old data.',
      types: [
        'Textual: JSON, XML, CSV',
        'Binary JSON variants (MessagePack, BSON)',
        'Tagged binary: Protocol Buffers, Thrift',
        'Schema-resolved binary: Avro',
        'Schema registry with compatibility checks',
      ],
      tradeoffs:
        'Schema-based binary formats are compact and checkable but need code generation or a registry and cannot be read by eye. JSON is readable and universal but repeats field names in every record, has no integer/float distinction or binary type, and keeps compatibility by convention rather than by a checked schema.',
      phrase:
        'I’d encode events with Protocol Buffers and a schema registry that rejects incompatible changes: new fields are optional with defaults, and removed tags are reserved, never reused.',
      hook: 'Old reads new, new reads old.',
      tldr: 'Pick an encoding whose rules let old and new code read each other’s data, then enforce those rules.',
      details: [
        'JSON’s limits (DDIA): integers above 2⁵³ lose precision in JavaScript, which is why Twitter’s API returns tweet IDs as both a number and a string; there are no binary strings, so Base64 adds 33%; and field names repeat in every record. DDIA’s sample record takes 81 bytes as JSON, 33 as Protocol Buffers and 32 as Avro.',
        'Protocol Buffers and Thrift identify fields by numeric tag, not name: renaming a field is safe in the binary encoding, changing a tag invalidates all existing data, added fields must be optional or have defaults, only optional fields may be removed, and a removed tag must never be reused.',
        'Avro has no tags: data is decoded with the writer’s schema and translated into the reader’s schema by field name, with the reader’s defaults filling missing fields. The reader must find the writer’s schema: once in a file header, by a version number stored with each database record, or by a schema ID in each message resolved through a registry.',
        'Who needs which direction: a database needs both, because data outlives code and old code may rewrite new records; services can upgrade servers before clients, so requests need backward compatibility and responses forward; producers and consumers on a queue deploy in any order, so messages need both.',
        'Old code can silently delete new fields: if it decodes a record into a model object without the new field and writes it back, the field is lost (DDIA’s Figure 4-7). Preserve unknown fields end to end, including when a consumer republishes events.',
      ],
      quiz: {
        q: 'Mid-way through a rolling deploy, v2 producers start writing an event field that v1 consumers have never seen, and the v1 consumers crash. Which property was missing?',
        choices: [
          'Backward compatibility: new code reading data written by older code',
          'Idempotency: consumers safely processing the same event twice',
          'Forward compatibility: old code reading data written by newer code',
          'Schema-on-write: the broker validating each event against a schema',
        ],
        answer: 2,
        why: 'Old v1 consumers reading v2 data is forward compatibility: they should have ignored the unknown field, as Protocol Buffers and Avro readers do. Backward compatibility is the other direction, which v2 code needs to read old events. Idempotency handles duplicates, not unknown fields, and brokers usually treat messages as opaque bytes, so validation belongs with producers and a registry.',
      },
      refs: [
        { src: 'ddia', ch: 4, sec: 'Thrift and Protocol Buffers' },
        { src: 'ddia', ch: 4, sec: 'Avro' },
        { src: 'ddia', ch: 4, sec: 'JSON, XML, and Binary Variants' },
        { src: 'ddia', ch: 4, sec: 'Modes of Dataflow' },
      ],
    },
    {
      id: 'online-schema-migrations',
      title: 'Online schema migrations',
      difficulty: 'hard',
      meaning:
        'Changing a production schema or data store without downtime by splitting the change into backward-compatible steps, a pattern called expand/contract: add the new structure, write to both, backfill old rows in throttled batches, switch reads, and only then remove the old structure.',
      why: 'A rolling deploy runs old and new code at the same time, so a schema change that breaks either version causes errors mid-deploy, and on large tables a naive ALTER or UPDATE can lock or rewrite billions of rows for hours. Acing’s lesson: a migration is complex and costly, so pick the right store up front and plan any migration step by step.',
      when: 'Renaming or splitting columns, changing types or keys, adding constraints or indexes to big tables, moving data between stores (images from SQL to an object store in Acing 7.7), or re-sharding: any change in which old and new code or old and new data must coexist.',
      example:
        'Renaming users.name to full_name on 300 M rows: (1) add a nullable full_name; (2) deploy code that writes both columns; (3) backfill 5,000 rows per batch by primary key, pausing whenever replica lag exceeds 2 s; (4) switch reads behind a flag and verify; (5) stop writing name; (6) drop it after a week’s soak.',
      types: [
        'Expand/contract (parallel change)',
        'Dual writes plus throttled backfill',
        'Online index build (CREATE INDEX CONCURRENTLY)',
        'Shadow-table copy and swap (gh-ost, pt-online-schema-change)',
        'Store-to-store migration with checkpoints',
      ],
      tradeoffs:
        'Expand/contract turns one change into several deploys over days or weeks, doubles writes during the transition, and needs verification tooling; backfills compete with production traffic for I/O and replication bandwidth. Skipping steps is faster but leaves no safe rollback once old code can no longer read the data.',
      phrase:
        'I’d run it as expand/contract: add the new column, dual-write, backfill in throttled batches, switch reads behind a flag, and drop the old column only after rollback is no longer needed.',
      hook: 'Expand, migrate, contract.',
      tldr: 'Make every intermediate state readable by both code versions, and remove the old shape last.',
      details: [
        'Every step must work with the code version before and after it, because rolling upgrades run both (DDIA). Renaming a column in one step breaks the old instances still querying the old name, so a rename becomes add, dual-write, backfill, switch reads, drop: five deploys.',
        'Data outlives code (DDIA): rows written years ago keep their old shape until rewritten. Most relational databases add a nullable column without rewriting the table, while a full-table UPDATE rewrites every row. MySQL historically copied the whole table on ALTER, which tools such as pt-online-schema-change and gh-ost avoid by copying into a shadow table and swapping it in.',
        'Backfill like Acing’s migration script: idempotent writes so reruns create no duplicates, checkpoints (a sorted ID list or a timestamp cursor) so a crash resumes instead of restarting, and errors logged and skipped rather than fatal. Throttle by batch size and pause on replica lag or rising p99 latency.',
        'Indexes and constraints: PostgreSQL’s CREATE INDEX CONCURRENTLY builds without blocking writes but runs longer and can leave an invalid index to drop if it fails; add check or foreign-key constraints as NOT VALID and validate them separately. Set a short lock timeout on DDL, because even a fast ALTER queued behind a long query blocks every query after it.',
        'Keep rollback cheap until the contract step: while both columns are written, rolling back is flipping the read flag. Verify before contracting (row counts, checksums, shadow reads comparing old and new), treat the drop as the one irreversible step, and between two stores prefer CDC replication to application dual writes, which can silently diverge.',
      ],
      quiz: {
        q: 'You must change orders.amount from integer cents to a decimal column on 2 B rows with zero downtime, under rolling deploys. Which plan is safe?',
        choices: [
          'Add amount_dec, dual-write, backfill in batches, switch reads, then drop amount',
          'Run ALTER TABLE to change the column type in place during low traffic',
          'Deploy code that reads the new type first, then run ALTER TABLE on the column',
          'Create a new table, copy every row in one transaction, then rename the tables',
        ],
        answer: 0,
        why: 'Expand/contract keeps old and new code working at every step and leaves rollback open until the drop. An in-place type change rewrites 2 B rows under a lock that blocks traffic. Deploying new-type readers first breaks them against the old column during the deploy, and a single 2 B-row copy transaction runs for hours, bloats the logs and misses every write made after it started.',
      },
      refs: [
        { src: 'acing', ch: 7, sec: '7.7' },
        { src: 'ddia', ch: 4, sec: 'Dataflow Through Databases' },
        { src: 'ddia', ch: 2, sec: 'Relational Versus Document Databases Today' },
      ],
    },
  ],
};
