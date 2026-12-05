/** Design Craigslist: a simple, read-heavy classifieds site partitioned by city (Acing ch. 7, DDIA ch. 4 and 5). */
export const guided = {
  id: 'craigslist',
  title: 'Design Craigslist',
  category: 'web-social',
  difficulty: 'medium',
  tags: ['read-heavy', 'GeoDNS', 'monolith', 'object store', 'post expiry'],
  concepts: [
    'back-of-envelope',
    'monolith-vs-microservices',
    'dns-geodns',
    'object-storage',
    'online-schema-migrations',
    'cache-aside',
    'cdn',
    'replication-lag',
    'message-queues',
    'search-indexing',
  ],
  refs: [
    { src: 'acing', ch: 7 },
    { src: 'acing', ch: 7, sec: '7.7' },
    { src: 'ddia', ch: 4, sec: 'Dataflow Through Databases' },
    { src: 'ddia', ch: 5, sec: 'Reading Your Own Writes' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Two user types (Acing’s user stories): posters create, edit, renew and delete posts and search their own, of which they may have many; viewers browse and search posts and contact posters. Posters log in before posting; viewers need no account.',
        'A post has a title, a few paragraphs of description, a price in a single currency (no conversion), a location and up to 10 photos of 1 MB each. Video may come in a later iteration.',
        'Lifetime: a post is deleted automatically after a week. The poster can renew it every 7 days through a click-through link in a reminder email.',
        'Viewers see the posts of any city from the last 7 days as a result list, possibly an endless scroll, apply filters, open a post, contact the poster (for example by email) and report fraud or misleading posts, such as a low price in the title and a higher one in the description.',
        'Out of scope: payments, which Craigslist avoids because currencies, taxes and payment processors differ by city; personalization, since posts are listed newest first; programmatically generated posts; account management; and video for now (Acing).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Scale: a Craigslist-like site may have over a billion users, but it is partitioned by geography, so the target is up to 10 million users in a single city (Acing).',
        'Availability: 99.9% uptime, which allows about 8.8 hours of downtime a year or 43 minutes a month (our arithmetic).',
        'Performance: viewers can see a post within seconds of its creation, and search and post views meet a 1-second P99.',
        'Security: posters log in before creating a post, through an authentication library or service (OpenID Connect, covered in Acing appendix B, is a popular mechanism); the chapter goes no further.',
        'Consistency (our addition, from DDIA): eventual consistency is fine for viewers, but a poster who edits a post and reloads must see the edit, which DDIA calls read-your-writes consistency.',
        'Simplicity (Acing 7.19.3): Craigslist is built to be maintained by a small team, so features stay few and well defined, new ones are rare, and every library or service dependency must earn its upkeep, because dependencies age and break.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Posts (Acing): in a city of 10 M people where 10% post an average of 10 posts a day, 10 M posts a day ÷ 86,400 s ≈ 116 posts/s, ~350/s at an assumed 3× peak. Ten posts a day per poster is a deliberately generous upper bound.',
        'Text: 10 M posts × 1 KB (about 1,000 letters) = 10 GB a day (Acing). One-week expiry keeps ~70 GB live, and each data center stores only its region’s posts plus backups of others, so one SQL host holds months of posts.',
        'Photos (our assumption, not in the book): 3 photos per post at the 1 MB cap is 30 TB a day, ~210 TB for a week of posts before replication, 3,000× the text. Acing’s “fits on one host” holds for the SQL data only, which is why photos go to an object store.',
        'Reads (assumption): if each of the 10 M users loads 10 pages a day, that is 100 M page loads ≈ 1,200/s, ~3,500/s at peak. Even against the generous write figure, reads outnumber writes about 10:1, so read scaling comes first.',
        'Cache (assumption): caching the hottest 1% of ~70 M live posts as ~10 KB HTML pages takes 700 K × 10 KB ≈ 7 GB, one Redis node.',
        'Uploads and saved searches (Acing): a post with 10 photos is one request of just over 10 MB, a few seconds to upload; a city has at most ~100 M saved search terms × ~10 characters ≈ 1 GB, which fits in one host’s memory.',
      ],
    },
    {
      name: 'API',
      points: [
        'Posts (Acing scribbles endpoints instead of writing a formal OpenAPI spec, which an interview has no time for): POST /post and PUT /post create or update a post and return its ID; GET /post/{id} and DELETE /post/{id} read and delete one.',
        'Browse and search: GET /post?search={string}, with a fixed set of filters checked on both the frontend and the backend: neighborhood (enum), minimum price, maximum price and condition (NEW, EXCELLENT, GOOD, ACCEPTABLE). A previous_last={postId} cursor, the paging technique of Acing 12.7, feeds the endless scroll.',
        'Viewer actions: POST /contact relays a viewer’s message to the poster by email; POST /report files an abuse report with the post ID, abuse type and a message.',
        'Housekeeping: DELETE /old_posts, called daily by a cron job, computes a cutoff timestamp and deletes every older post, unlike DELETE /post/{id}, a single-row delete. GET /health can be the framework’s default or report P99 and availability per endpoint.',
        'Accounts: POST /signup, POST /login and DELETE /user; account management itself is out of scope.',
        'Our additions: POST /saved_search { search_term } for daily digests (Acing 7.19.7 describes it without a path) and POST /post/{id}/renew behind the reminder email’s link. Photo uploads appear as POST /file requests in Acing’s sequence diagrams.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Post is denormalized so one row renders a post with no JOIN (Acing 7.3): id PRIMARY KEY, created_at, poster_id, location_id, title, description, price, condition, country_code, state, city, street_number, street_name, zip_code, phone_number, email. User holds id, first_name, last_name and signup_ts.',
        'Images (id, ts, post_id, image_address) maps each photo to its key in an object store such as S3 or Azure Blob Storage; Report (id, ts, post_id, user_id, abuse_type, message) holds abuse reports; saved_search (timestamp, user_id, search_term) holds subscriptions (7.19.7).',
        'Tags (7.19.4): up to about three per post, stored as a comma-separated column on Post or, normalized, in a post_tag junction table (post_id, tag_id) against a tag dimension table. Tags can nest, as in Real estate > Transaction type > Rent.',
        'Fixes (ours): Acing types phone_number as an integer, which drops leading zeros and the “+” of country codes, and most 10-digit US numbers overflow a 32-bit INT (max ≈ 2.1 billion), so store it as text. Add expires_at, which renewal pushes out by 7 days and the expiry job deletes by.',
        'Indexes (general practice, not in the books): (city, created_at) for a city’s newest posts, poster_id for a poster’s own posts, expires_at for the expiry job, and post_id on Images and Report.',
        'Store choice (Acing): user-facing queries need low latency, so SQL (or an in-memory store such as Redis), not NoSQL on HDFS, which is for large batch jobs. A region’s posts fit on one host, so partition by city across data centers instead of sharding.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Two starting points, in order of complexity (Acing 7.4): a monolith that uses an authentication service and an object store, or a client frontend, a stateless backend, SQL, an object store and an authentication service. Both log to a logging service from day one.',
        'Acing builds the second for the rest of the chapter: the frontend calls the backend, which keeps post data in SQL, and the client reads photos from the object store (7.6).',
        'The full picture (7.18) adds a Redis cache of popular post pages, an Elasticsearch index, a shared email (notification) service, a CDN for CSS and JavaScript, batch ETL jobs for expiry, renewal reminders and saved-search digests, and shared logging, monitoring and alerting.',
        'Managed cloud services suit a small team: apart from the client and backend, everything can be rented, such as RDS for SQL, S3, ElastiCache, CloudFront, SNS for notifications, CloudSearch, CloudWatch for monitoring and Lambda functions on cron schedules for batch jobs (Acing).',
        'Read: GeoDNS sends the browser to the data center that serves its city; the backend returns the post from Redis or SQL, and the client downloads its photos from the object store in parallel.',
        'Write: the backend stores the post row in SQL and returns its ID, the photos go to the object store, and the post is indexed for search. Acing needs no distributed transaction here, even though one post spans two stores (7.8).',
      ],
      diagram: `Browser / app ─DNS: craigslist.org─► GeoDNS ─► IP of the city’s data center
  │
  ├─HTTP─► Load balancer ─► Backend (stateless) ─hot pages─► Redis (LRU)
  │                              │
  │      ┌───────────────┬───────┴───────┬────────────────┐
  │      │ write         │ index         │ photo upload   │ email
  │      ▼               ▼               ▼                ▼
  │  SQL leader    Elasticsearch   Object store     Email service
  │      │ binlog                        ▲
  │      ▼                               │
  │  SQL followers (+ 2 other DCs)       │
  ├─GET photos, in parallel ─────────────┘
  └─CSS, JavaScript ─► CDN and browser cache

Batch ETL (cron): DELETE /old_posts, renewal reminders, saved-search digests
Logging, monitoring and alerting serve every component`,
    },
    {
      name: 'Deep dive: a monolith that stores whole pages',
      points: [
        'Acing’s first proposal (7.5), unusual enough to surprise an interviewer and the book’s only monolith: one application holds both the UI and the backend and stores each post’s complete web page, photos included, in the object store, leaving most Post columns unused.',
        'It fits because Craigslist is mostly static: on the home page only the location bar (“SF bay area” with links such as “sfc”) and the list of nearby cities vary, and pages such as help, safety, privacy and about craigslist are fixed content.',
        'Costs: HTML, CSS and JavaScript are duplicated in every stored post, which takes extra storage; new fields cannot reach old posts, tolerable when posts vanish after a week; a native mobile app cannot share the backend; and analytics must parse HTML, a minor cost handled with scripts.',
        'Mobile mitigation: a progressive web app, or a responsive web app (CSS media queries per phone, tablet and desktop) wrapped in WebViews such as React Native WebView, Android WebView or iOS WKWebView, so no native UI components are needed.',
        'Variant (7.19.3): store each post page as a key-value pair, post ID → HTML document, in the database or CDN, and build search indexes over the post IDs. Post shrinks to (id, ts, poster_id, location_id, post_url), and a new field needs no SQL migration.',
        'Decision: Acing presents the monolith as a legitimate answer, then builds the conventional frontend, backend, SQL and object store design that its schema assumes, keeping stored pages as a simplicity option. Cost: more services to run; the monolith would instead cost duplicated storage, HTML parsing and no shared mobile backend.',
      ],
    },
    {
      name: 'Deep dive: writing and reading posts with photos',
      points: [
        'Where photos live (7.6): kept in SQL, every photo download passes through a backend host, adding load, latency and failures on flaky networks; an object store serves them directly. Since each post holds at most 10 photos of 1 MB, a SQL table of image blobs is simplest if photos never grow.',
        'Upload path A (7.8): POST /post writes the row and returns the post ID, then the client uploads the photos to the object store one at a time or in parallel. The backend need not scale with photo traffic and a hop disappears, but it returns 200 without knowing whether the photos arrived.',
        'Upload path B: the backend uploads the photos itself and returns 200 only after all of them are stored. The object store stays private, so there is no auth to build on it and a smaller attack surface, and viewers always see every photo; but the backend must scale with the object store.',
        'Acing’s hybrid: clients write photos through the backend and read them from the CDN. Sending all photos in one request (just over 10 MB, a few seconds) is simpler than one request per photo, but a retry resends everything.',
        'Read path: GET the post from the backend (Redis or SQL), then fetch its photos from the object store in parallel; the files sit on different, replicated storage hosts, so parallel downloads do not queue behind one host.',
        'Decision: an object store from day one, uploads through the backend, reads straight from the store (7.11 finds a CDN of little use for photos). Cost: backend hosts carry ~350 MB/s of uploads under our photo assumption; pre-signed upload URLs (general practice, not in Acing ch. 7) would offload that and keep the store private.',
      ],
    },
    {
      name: 'Deep dive: migrations are troublesome',
      points: [
        'Why it matters (7.7): photos kept in SQL today must move to an object store later, and moving data between stores is troublesome, tedious and costly. Acing’s lesson: unless it is a throwaway proof of concept, set up the right stores at the start.',
        'Simplest migration, assuming each store acts as one entity and downtime is allowed: disable writes (in-flight writes get 500s; warn users by email, push or banner), then run a Python script on a laptop that GETs each record and POSTs it to the new store. It suits a one-off job that finishes in hours.',
        'Restartable: the script will die from bugs or network errors, so writes must be idempotent, and it checkpoints copied IDs to local disk in batches, since disk writes are slow. Checkpoints need a stable read order: a sorted ID list saved locally, or an ordinal field such as the date.',
        'Errors and size: log each failed record and keep going, then fix and rerun just those. Too big for a laptop, the script runs inside the data center on each host, which avoids downtime: drain the host’s connections, copy its data, retire it.',
        'DDIA’s angle: data outlives code. A deploy replaces code in minutes, but stored rows keep their old shape until rewritten; most relational databases add a nullable column without rewriting rows; and old code in a rolling deploy can read, update and write back a row, dropping a field it does not know.',
        'Decision (our synthesis): the object store from day one; additive, nullable columns for schema changes, so one-week expiry retires old-shape rows without a backfill; idempotent, checkpointed scripts for any real migration. Cost: object-store plumbing before photos need it; and 99.9% (~43 minutes a month) cannot absorb a multi-hour offline migration unless maintenance is exempt.',
      ],
    },
    {
      name: 'Deep dive: city partitions, caching and CDN',
      points: [
        'Functional partitioning by city (7.9), the first scaling step: deploy to several data centers and route each user to the one serving their city, usually the nearest. Each data center’s SQL cluster holds only its cities and replicates to SQL services in two other data centers through MySQL’s binlog.',
        'Craigslist’s way: a subdomain per city. The craigslist.org server maps the client’s IP address to a location and answers with a 3xx redirect to, say, sfbay.craigslist.org, which browsers, the OS and ISPs can cache; a second DNS lookup then finds that city’s data center.',
        'GeoDNS (7.10), Acing’s choice: one lookup of craigslist.org returns the IP of the data center for the user’s location, a city drop-down replaces the subdomain, and a static page lists every city. GeoDNS sees the DNS resolver’s location rather than the user’s, which the drop-down corrects (general practice, not in the books).',
        'Cache (7.10): a post priced far below market can draw a burst of reads that breaks the 1 s P99 with 504s. Cache popular posts in Redis (LRU), keyed by post ID, value the whole HTML page; an image service fronting the object store can cache photos. Refresh an entry when its post is edited.',
        'CDN (7.11): Craigslist has little static media shown to all users; its CSS and JavaScript total a few MB, which browser caching also covers. Photos are each seen by few viewers, so they stay in the object store; Acing’s summary warns against assuming a CDN.',
        'Decision: GeoDNS city routing, a Redis page cache and browser caching, with a CDN only for static assets. Cost: browsing a distant city reaches across to its data center, a cached page can lag an edit briefly, and a data center outage takes its cities down until traffic moves to a replica.',
      ],
      diagram: `Subdomain redirect (what Craigslist does)
Browser ─DNS: craigslist.org─► IP ─GET─► server maps client IP → city
   ◄─3xx to sfbay.craigslist.org (cacheable by browser, OS and ISP)
   ─DNS: sfbay.craigslist.org─► IP ─GET─► SF data center ─► city page

GeoDNS (Acing’s choice: one lookup)
Browser ─DNS: craigslist.org─► GeoDNS ─► IP of the local data center
   ─GET posts for the city picked in a drop-down─► that city’s page`,
    },
    {
      name: 'Deep dive: search and saved searches',
      points: [
        'Search (7.15): an Elasticsearch index over the Post table, with filters such as poster, price, condition, location and recency built in. SQL’s LIKE with a %term% pattern is only a stopgap: no fuzzy matching, stemming, tokenization or boosting (Acing 2.6).',
        'Freshness: index new and edited posts and delete expired ones through the Bulk API. Indexing on each write keeps posts searchable within seconds; a periodic job would not (our inference). A mapping change is easiest as a new index that replaces the old one, since Elasticsearch’s reindex operation is expensive (2.6).',
        'One host per query (7.19.11): fanning a query out to many hosts and merging the results costs latency and money, so keep each city’s index on one host through one-week retention, smaller posts and, if needed, separate tables per category; not compression, since searching compressed data is too expensive.',
        'Saved searches (7.19.7): POST /saved_search stores (timestamp, user_id, search_term) under a character limit. Each user gets one daily notification covering all their terms, with up to 10 results per term: link, title, price and the first 100 characters of the description.',
        'Digest job (7.19.8–9): query each user’s terms in turn, leaning on Elasticsearch’s cache for repeats, or deduplicate first with SELECT DISTINCT LOWER(search_term), at most ~1 GB, then search each term once and notify its subscribers. Acing’s query keeps only searches saved yesterday; the one-day filter belongs on the posts searched (our correction).',
        'Decision: one Elasticsearch index per city, updated on every write, and the deduplicated digest job. Cost: a second copy of every post to sync, deletes included, and digests resent after a crash. Acing offers a distributed transaction, or an in-app “already shown” check that cannot cover email or SMS; checkpointing finished users bounds repeats (general practice).',
      ],
    },
    {
      name: 'Expiring posts, renewals and reports',
      points: [
        'Expiry (7.16): a daily cron job calls DELETE /old_posts, which computes the cutoff and deletes older posts and their Redis keys. Cron beats Airflow here: a post living a few extra days is harmless, and cron is easier for the next engineer. Test changes in staging; deleting posts early is the real risk.',
        'Cascade (our addition): the same job must delete each post’s photos from the object store and its document from the search index. At the book’s 10 M posts a day, delete in small batches so locks stay short (general practice).',
        'Why delete (Acing): cheaper storage, faster reads and indexing, cheaper copies and migrations, and less exposure in a breach. Against: lost analytics, laws that require retention, and a deleted post’s URL reused for a new post (fine for public posts, not personal data). Archiving compressed data to tape or Glacier is the middle way.',
        'Renewal reminders (7.14): a batch ETL job queries SQL for posts reaching 7 days and asks the shared email service to send each poster a renewal link. Run it a day before expiry, so the link arrives before the delete job (our adjustment).',
        'Reports (7.19.1): POST /report writes a Report row; past a threshold the post is taken down and the poster emailed. A banned poster loses login and posting but can still browse and email posters; appeals go to an admin, and blocking unwanted email is left to each user’s email account.',
        'Decision: cron-driven batch jobs for expiry and reminders, and a report threshold for takedowns. Cost: expired posts linger for up to a day, and mass reports can take down an honest post until an admin reviews the appeal (our observation).',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Reads (7.12): city partitions and the cache should suffice; past them, add SQL followers with leader-follower replication. Followers lag, so read a poster’s own posts from the leader (DDIA’s read-your-writes rule) while viewers read from followers.',
        'Writes (7.13) matter only if posting opens to programs through a public API, which Acing treats as hypothetical. First use the database’s fast-insert path (Acing cites SQL Server’s ExecuteNonQuery at thousands of INSERTs per second) and batch commits, which flush the log once per batch instead of once per INSERT.',
        'Absorb spikes with Kafka: a stateless Post Producer service behind a load balancer writes each new or edited post to a Post topic, and a Post Writer consumer drains it into the SQL leader. Costs: complexity, less if the company already runs Kafka, and longer eventual consistency, which works against “visible within seconds”.',
        'Beyond one leader: dedicated SQL clusters for write-heavy categories, though the application must then know which cluster holds which category, so query logic leaks out of the SQL service; or NoSQL such as Cassandra, or Kafka with HDFS. A rate limiter in front of the backend stops DDoS and greedy clients (7.13, 7.19.10).',
        'One global listing (7.19.11): with every post behind a single URL, the Post table and index outgrow one host. Keep each query on one host anyway through short retention, smaller posts and per-category tables, with the category → table map in the application or in Redis.',
        'At 10× the book’s post rate (~1,200 posts/s, ~3,500 at peak), batch commits or the Kafka buffer keep one SQL leader per city; photos (~300 TB a day under our assumption) are the object store’s problem; the search index outgrows one host first, forcing category splits (our estimate).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Acing only poses the question (7.19.2): how does each component fail, and which corner cases cause failures? The answers here are ours, built from the chapter’s components.',
        'Redis down: read from SQL at higher latency, since the cache only accelerates. Elasticsearch down: browse the city’s newest posts from SQL on the (city, created_at) index, with filters but no free-text search.',
        'SQL leader down: promote a follower; until then serve reads from followers and the cache and refuse new posts with a clear message, a read-only mode. Object store down: show posts without photos; because uploads go through the backend, new posts fail cleanly rather than publish without photos.',
        'Data center down: its cities’ data is replicated in two other data centers, so DNS moves those cities there, losing only writes that asynchronous replication had not yet shipped.',
        'Batch jobs: expiry is idempotent (rerunning a delete by cutoff is safe) and a repeated reminder is harmless, so a failed run simply reruns; a missed expiry raises a low-urgency alert (7.17). Email service down: queue and retry; posts stay readable.',
        'Spikes and abuse: the rate limiter sheds excess requests per client, and with Kafka in front of SQL a write burst becomes queue lag instead of errors, at the price of posts appearing late.',
      ],
    },
    {
      name: 'Monitoring and alerting',
      points: [
        'Acing 2.5’s four signals: latency against the 1 s P99 for search and post views, traffic against load-tested limits, 4xx and 5xx errors, and saturation of CPU, memory, I/O and storage.',
        'Data checks (7.17): the database batch auditing service of Acing ch. 10 raises a low-urgency alert if old posts were not removed.',
        'Anomaly detection (7.17) on the number of posts added and removed, searches for one particular term, and posts flagged as inappropriate; a surge in any of them points to a bug, a bot or a fraud wave.',
        'Freshness (our additions): time from POST /post until the post is searchable, Kafka consumer lag when the queue is used, follower and cross-data-center replication lag, and the cache hit ratio.',
        'Analytics (7.19.5): daily batch ETL jobs feed dashboards of items per tag, the most-clicked tags, tags whose viewers contact posters most, the fastest-selling tags (how soon posters remove their posts), and where and when reported and confirmed fraud occurs.',
        'Practices (7.19.3): dashboards, runbooks, automated tests and automated debugging, so a small team can run the site.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: city partitions behind GeoDNS; a stateless backend over one SQL leader per region with replicas in two other data centers; photos in an object store, uploaded through the backend; a Redis cache of whole post pages; an Elasticsearch index per city; cron jobs for expiry, reminders and digests.',
        'Tradeoffs accepted: more services than the monolith, posts that linger up to a day past expiry, replication lag that leader reads hide from posters, and backend hosts that carry photo uploads.',
        'Next steps (7.19): hierarchical categories and tags; A/B tests that roll new features and designs out to a growing share of users; personalization and recommendations, which Craigslist does not offer; and detection of forbidden words or phrases, possibly with machine learning.',
        'Local regulations (7.19.12): permitted goods and data rules differ by jurisdiction. Start by hiding sections in clients by the country of the user’s IP; if rules multiply, add a regulations service that admins configure, with separate admin and viewer services synced periodically (CQRS), since reads dwarf writes. Craigslist dropped Personals everywhere in 2018.',
      ],
    },
  ],
  summary:
    'Craigslist has posters, who log in to publish posts with up to 10 photos that expire after a week unless renewed, and viewers, who search and filter a city’s recent posts, email posters and report fraud. Acing’s generous 10 M posts a day per city is ~116 posts/s and 10 GB of text a day, so a week of posts fits one SQL host per region, while photos, tens of TB a day, belong in an object store. GeoDNS routes each city to a data center whose SQL cluster replicates to two others. A stateless backend writes posts to SQL and uploads photos itself, so a post is complete when it returns 200; Redis caches whole pages of popular posts, Elasticsearch indexes posts on every write, and a CDN serves only CSS and JavaScript. Cron jobs delete expired posts, send renewal reminders and build saved-search digests. Picking the object store early avoids a migration; a monolith storing whole HTML pages is a valid simpler answer.',
};

export const practice = {
  prompt:
    'Design a classifieds site like Craigslist. Each city has up to 10 million users; posters create posts with up to 10 photos that expire after a week unless renewed, and viewers search and filter a city’s posts, contact posters by email and report fraud. Availability is 99.9%, with a 1-second P99 for search and viewing.',
  stages: [
    {
      q: 'What do you clarify before designing Craigslist?',
      sample:
        'There are two kinds of users: posters, who log in to create, edit, renew and delete posts, and viewers, who browse without an account. A post has a title, description, price, location and up to 10 photos of 1 MB each, and it expires after a week unless renewed through an email link. Viewers search and filter a city’s posts from the last 7 days, contact posters by email and report fraud. The targets are 10 million users per city, 99.9% availability, posts visible within seconds and a 1-second P99; payments and personalization are out of scope.',
      keywords: [
        ['poster', 'viewer', 'two user types'],
        ['photo', 'image'],
        ['week', '7 days', 'seven days', 'expire', 'renew'],
        ['search', 'filter'],
        ['report', 'fraud'],
        ['10 million', '99.9', 'p99'],
      ],
    },
    {
      q: 'Estimate the post rate, storage and read load for one large city.',
      sample:
        'Acing assumes 10 million people, 10% of them posting 10 posts a day, which is 10 million posts a day or about 116 per second. At 1 KB of text each that is 10 GB a day, about 70 GB for a week of live posts, which fits on a single SQL host. Photos are the real volume: at three 1 MB photos per post that is about 30 TB a day, so they belong in an object store. If each user loads 10 pages a day, reads run at about 1,200 per second, roughly ten times the writes.',
      keywords: [
        ['116', 'per second'],
        ['10 gb', 'gigabyte'],
        ['single host', 'one host', '70 gb'],
        ['30 tb', 'terabyte', 'object store'],
        ['1,200', 'read heavy', 'reads'],
      ],
    },
    {
      q: 'Which API endpoints and tables do you define?',
      sample:
        'Posts use POST and PUT /post to create or update, GET and DELETE /post/{id}, and GET /post?search= with filters for neighborhood, price range and condition plus a pagination cursor; POST /contact emails the poster, POST /report records abuse, and a daily cron job calls DELETE /old_posts. The Post table is denormalized so one row renders a post without JOINs: title, description, price, condition, location fields and contact details. An Images table maps each post to image_address keys in the object store, and Report and saved_search tables hold reports and subscriptions. I would store phone numbers as text and index (city, created_at) for a city’s newest posts.',
      keywords: [
        ['get /post', 'post /post', 'endpoint'],
        ['denormalized', 'no joins'],
        ['image_address', 'images table', 'object store'],
        ['report', 'abuse'],
        ['old_posts', 'cron'],
        ['filter', 'pagination', 'cursor'],
      ],
    },
    {
      q: 'Sketch the high-level architecture. Would a monolith be acceptable?',
      sample:
        'GeoDNS sends each user to the data center that serves their city, where a load balancer fronts a stateless backend. The backend reads and writes posts in SQL, caches popular post pages in Redis, indexes posts in Elasticsearch and sends email through a shared service, while photos live in an object store and a CDN serves only CSS and JavaScript. Cron batch jobs delete expired posts, send renewal reminders and build saved-search digests. A monolith that stores each post as a complete HTML page in the object store is a legitimate simpler answer, at the cost of duplicated markup, HTML parsing for analytics and no backend shared with a native app.',
      keywords: [['geodns', 'dns'], ['stateless', 'backend'], ['sql', 'database'], ['redis', 'cache'], ['object store', 's3'], 'monolith'],
    },
    {
      q: 'Where do photos live, how are they uploaded, and what if you start with them in SQL?',
      sample:
        'Photos go in an object store, because serving them from SQL pushes every download through the backend and adds load, latency and failures. Clients could upload straight to the object store after creating the post, which saves backend capacity but lets a post go live with missing photos; uploading through the backend returns 200 only when every photo is stored and keeps the object store private. Starting in SQL means a later migration: an idempotent, checkpointed script copies records in a stable order, logs failures and keeps going, and needs downtime or a per-host drain. Acing’s lesson is to pick the right stores at the start.',
      keywords: [
        ['object store', 's3', 'blob'],
        ['through the backend', 'backend'],
        ['migration', 'migrate'],
        ['idempotent', 'idempotency'],
        ['checkpoint', 'checkpointing'],
        ['downtime', 'drain'],
      ],
    },
    {
      q: 'How does the system handle failures, and what changes if programs start posting at high write rates?',
      sample:
        'If Redis fails we read from SQL at higher latency, if Elasticsearch fails viewers browse their city’s newest posts straight from SQL, and if the object store fails posts show without photos. A follower replaces a failed SQL leader, and each city’s data is replicated to two other data centers, so DNS can move a city whose data center goes down. For write spikes I would use batch commits, then Kafka between a stateless producer service and a single writer to the SQL leader, accepting longer eventual consistency, plus a rate limiter. Expiry is a non-critical cron job, with a low-urgency alert if old posts were not removed.',
      keywords: [
        ['fall back', 'from sql', 'without photos', 'degrade'],
        ['follower', 'replica', 'failover', 'replicated'],
        ['kafka', 'queue'],
        ['rate limiter', 'rate limit'],
        ['eventual consistency', 'eventually consistent'],
        ['low urgency', 'alert'],
      ],
    },
  ],
  summary:
    'I would separate posters, who log in to publish posts with up to 10 photos that expire after a week unless renewed, from viewers, who search a city’s recent posts, email posters and report fraud. At up to 10 M posts a day per city (~116/s) the text is about 10 GB a day, so a week fits one SQL host per region, and photos go to an object store. GeoDNS routes each city to a data center whose SQL leader replicates to two others; a stateless backend writes posts to SQL, uploads photos itself, caches popular post pages in Redis and indexes posts in Elasticsearch. Cron jobs delete expired posts, send renewal reminders and build saved-search digests. I would choose stores up front to avoid migrations, read a poster’s own posts from the leader, add Kafka and a rate limiter only if programs post, and fall back to SQL browsing when search or the cache fails.',
};
