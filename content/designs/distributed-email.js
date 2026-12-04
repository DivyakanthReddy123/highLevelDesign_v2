/** Design a distributed email service like Gmail or Outlook (Xu Vol. 2 ch. 8). */
export const guided = {
  id: 'distributed-email',
  title: 'Design a Distributed Email Service',
  category: 'infrastructure',
  difficulty: 'hard',
  tags: ['SMTP', 'mail queues', 'partition by user', 'deliverability', 'email search', 'WebSocket'],
  concepts: [
    'back-of-envelope',
    'data-modeling',
    'normalization-denormalization',
    'sharding',
    'object-storage',
    'message-queues',
    'retries-backoff',
    'search-indexing',
    'realtime-delivery',
    'multi-region-dr',
  ],
  refs: [
    { src: 'xu2', ch: 8 },
    { src: 'ddia', ch: 5, sec: 'Handling Node Outages' },
    { src: 'ddia', ch: 6, sec: 'Partitioning Secondary Indexes by Document' },
    { src: 'ddia', ch: 3, sec: 'SSTables and LSM-Trees' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'A large-scale email service like Gmail, Outlook or Yahoo Mail for 1 B users (Xu); Gmail alone had over 1.8 B active users in 2020.',
        'Features: send and receive emails, fetch all emails, filter by read and unread status, search by subject, sender and body, and block spam and viruses. Emails can carry attachments.',
        'Clients talk to the service over HTTP. Native clients traditionally use SMTP, POP, IMAP and vendor protocols, but this design treats those as legacy; mail servers still exchange mail with the rest of the internet over SMTP.',
        'Out of scope: authentication, which the interviewer drops, plus compliance and advanced security features, which Xu leaves for the wrap-up.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Reliability: email data is never lost (Xu).',
        'Availability: email and user data are replicated automatically across nodes, and the system keeps working through partial failures.',
        'Scalability: performance does not degrade as users and emails grow.',
        'Flexibility and extensibility: new features and components are easy to add. POP and IMAP support very little, so the service needs its own protocol, an HTTP API.',
        'Consistency per mailbox: read state, folders and sent mail must be correct, so each mailbox favors consistency over availability (Xu’s consistency trade-off).',
        'Latency (assumption; Xu sets no targets): an inbox loads in a few hundred milliseconds, and new mail appears in an open client within seconds of being accepted.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Sending (Xu): 1 B users × 10 emails a day ÷ 10^5 s ≈ 100 K emails/s. Xu rounds a day up to 10^5 s; with 86,400 s it is ~116 K/s, and ~230 K/s at an assumed 2× peak.',
        'Receiving: each user gets 40 emails a day (Xu), so 4 × 10^10 deliveries a day ÷ 86,400 s ≈ 460 K mailbox writes/s.',
        'Metadata, which is everything except attachments, at 50 KB per email (Xu): 1 B × 40 × 365 × 50 KB = 730 PB a year, about 2 PB a day.',
        'Attachments: 20% of emails carry one, averaging 500 KB (Xu): 1 B × 40 × 365 × 0.2 × 500 KB = 1,460 PB a year, about 4 PB a day. The book’s arithmetic checks out.',
        'Ingest: ~6 PB a day ÷ 86,400 s ≈ 70 GB/s ≈ 0.55 Tbps of new mail before replication, so storage must be distributed and partitioned from day one.',
        'Cache (assumption): the first page of each inbox (50 headers × ~1 KB) for 300 M daily users is 50 KB × 3 × 10^8 ≈ 15 TB of Redis.',
      ],
    },
    {
      name: 'Email 101 and the traditional mail server',
      points: [
        'SMTP (Simple Mail Transfer Protocol) moves email from one mail server to another; in Xu’s traditional flow, the client also submits mail to its own server over SMTP.',
        'POP downloads each email in full to one device and deletes it from the server, so mail lives on one computer or phone and a large attachment slows every download. IMAP leaves mail on the server, downloads headers first and a message only when opened, so it works on slow connections and across devices; it is the most widely used protocol for individual accounts.',
        'HTTPS is not a mail protocol, but webmail uses it, and Outlook talks to mobile devices over HTTPS with its ActiveSync protocol (Xu).',
        'DNS: the sending server looks up the MX records of the recipient’s domain and tries the lowest priority number first. For gmail.com that is gmail-smtp-in.l.google.com (priority 5), then alt1 (priority 10) if the connection fails.',
        'Attachments travel inside the message, commonly Base64-encoded, using MIME. Providers cap their size, for example Outlook at 20 MB and Gmail at 25 MB as of June 2021.',
        'Traditional server: one machine per domain runs SMTP and IMAP/POP servers over local storage, with each email a file in the user’s Maildir (cur, new, tmp). It stops scaling because retrieving and backing up billions of files makes disk I/O the bottleneck, a damaged disk or a dead server loses mail or access, and the old protocols cannot support threads, labels or search for billions of users.',
      ],
    },
    {
      name: 'API',
      points: [
        'POST /v1/messages sends a message to the recipients in its To, Cc and Bcc headers (Xu).',
        'GET /v1/folders → [{ id, name, user_id }]. The default folders follow RFC 6154: All, Archive, Drafts, Flagged, Junk, Sent and Trash.',
        'GET /v1/folders/{folder_id}/messages → message summaries, newest first. Xu notes a real API needs pagination, for example a cursor on the last email_id and a limit (the cursor form is our assumption).',
        'GET /v1/messages/{message_id} → { user_id, from: { name, email }, to: [{ name, email }], subject, body, is_read } plus references to attachments.',
        'Beyond Xu’s list (assumption): PATCH /v1/messages/{message_id} { is_read, folder_id } to mark as read or move, GET /v1/search?q=&from=&unread= for search, and a WebSocket channel that pushes new-mail events.',
        'Between servers, SMTP stays, since that is how the rest of the internet delivers mail; native mobile clients can still reach SMTP, POP and IMAP endpoints (Xu lists these as other API surfaces).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Partition by user_id: almost every operation (fetch, mark as read, search) touches only one user’s mail, so each user’s data sits on one shard. The limit is that messages are not shared between mailboxes; each recipient gets a copy (Xu).',
        'folders_by_user: partition key user_id, with folder_id and folder_name, so one partition lists all of a user’s folders.',
        'emails_by_folder: partition key (user_id, folder_id) and clustering key email_id, a TIMEUUID in descending order, so the newest mail comes first; columns from, subject, preview and is_read.',
        'emails_by_user: partition key user_id and clustering key email_id; columns from, to (a list), subject, body and attachments (a list of filename and size). It serves “get one email”.',
        'attachments: email_id and filename identify each file, and url points to it in object storage. Partition by email_id and cluster by filename so one email’s files sit together; Xu’s table marks the two keys the other way round, which would group unrelated emails’ files by filename.',
        'Stores: metadata in a wide-column NoSQL store (see the metadata database deep dive), attachment bodies in object storage such as S3, recent emails in Redis, and the search index in a search store.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Why not scale the traditional server: it was built for one machine, keeping data in sync across servers is hard, and keeping mail out of recipients’ spam folders is harder still, so the distributed design leans on cloud building blocks (Xu).',
        'Webmail and web servers: users read and send mail in browsers. Web servers are public request/response services for login, signup and profiles, and every email API call, such as sending, loading folders and listing a folder’s mail, goes through them.',
        'Real-time servers push new mail to clients. They are stateful because they hold persistent connections; WebSocket is the cleaner option, with long polling as the fallback where browsers lack support. Apache James, for example, implements JMAP over WebSocket.',
        'Storage layer: a metadata database (subject, body, from, to); an attachment store in object storage such as S3, because attachments reach 25 MB while Cassandra blobs are practical only under ~1 MB and would crowd out its row cache; a distributed cache (Redis) for the recent emails clients load again and again; and a search store, a distributed document store with an inverted index.',
        'Two flows tie them together: sending through an outgoing queue and SMTP outgoing workers, and receiving through SMTP servers, an incoming queue and mail processing workers.',
      ],
      diagram: `                Webmail (browser)
          HTTPS │             │ WebSocket (long polling as fallback)
                ▼             ▼
          Web servers    Real-time servers (stateful, push new mail)
                │             │
                ▼             ▼
  Storage layer: metadata DB · attachment store (S3) ·
                 distributed cache (Redis) · search store
  send:    web servers ─► outgoing queue ─► SMTP outgoing ─► internet
  receive: internet ─► SMTP servers ─► incoming queue ─► mail processing`,
    },
    {
      name: 'Deep dive: the sending flow',
      points: [
        'Steps 1–3 (Xu fig. 8.6): webmail sends the email over HTTPS to a load balancer, which enforces the rate limit and routes it to web servers; they validate it against rules such as the size limit.',
        'Same-domain shortcut: if the recipient is on our own domain, the web server checks the email for spam and viruses and writes it straight into the sender’s Sent folder and the recipient’s Inbox, where the recipient fetches it through the API; no queue is needed.',
        'Step 4: a valid email goes to the outgoing queue with all the metadata needed to build it; an attachment too large for the queue is stored in the object store and the queued message carries its reference. An email that fails validation goes to the error queue.',
        'Steps 5–7: SMTP outgoing workers pull from the outgoing queue, make sure the email is free of spam and viruses, store it in the Sent folder and send it over SMTP to the recipient’s mail server.',
        'The queue decouples the workers from the web servers, so each scales on its own. Xu watches the queue size closely: a backlog means either the recipient’s server is unavailable, so retry later with exponential backoff, or there are too few workers, so add consumers.',
        'Decision: asynchronous sending through an outgoing queue, a separate error queue and backoff retries. Cost: “sent” in the UI means queued, not delivered, and a failure surfaces later as a bounce (general practice, not in the books).',
      ],
      diagram: `Webmail ─1 HTTPS─► Load balancer ─2 rate limit─► Web servers (3 validate)
  Web servers ─┬─ same domain: spam and virus check, write Sent + Inbox
               ├─4a valid───► Outgoing queue (big attachment: S3 pointer)
               └─4b invalid─► Error queue
  Outgoing queue ─5─► SMTP outgoing workers ─7 SMTP─► recipient’s server
                      (spam, virus, retry)           (found by MX lookup)
                        └─6─► Sent folder in the storage layer`,
    },
    {
      name: 'Deep dive: the receiving flow',
      points: [
        'Steps 1–2 (Xu fig. 8.7): incoming email reaches the SMTP load balancer, which spreads it over SMTP servers. An email acceptance policy at the SMTP-connection level bounces invalid email before any processing is spent on it.',
        'Steps 3–4: an attachment too large for the queue goes to S3 first; the email goes onto the incoming email queue, which decouples mail processing workers from SMTP servers so each scales on its own, and buffers surges in volume.',
        'Step 5: mail processing workers filter spam, stop viruses and run the other checks.',
        'Step 6: a valid email is stored in the metadata database, the cache and the object store.',
        'Steps 7–10: if the recipient is online, the email goes to the real-time servers, which push it over WebSocket. An offline user gets it later, when webmail calls the web servers’ RESTful API and they read new mail from the storage layer.',
        'Decision: queue-buffered processing with push to online users and pull for the rest. Cost: mail is visible only after spam and virus checks, so a processing backlog delays delivery, and real-time servers are stateful, which makes them harder to scale and fail over.',
      ],
      diagram: `Sender’s server ─1 SMTP─► SMTP load balancer ─2─► SMTP servers
                          (acceptance policy bounces invalid mail)
SMTP servers ─3─► large attachments to S3
SMTP servers ─4─► Incoming queue ─5─► Mail processing (spam, virus)
                                      ├─6─► metadata DB, cache, S3
                                      ├─7 online─► Real-time servers
                                      │            └─8 WebSocket─► Webmail
                                      └─ offline: 9 webmail calls the REST
                                         API, 10 web servers read storage`,
    },
    {
      name: 'Deep dive: the metadata database',
      points: [
        'Characteristics (Xu): headers are small and read often; bodies range from small to large but are read about once; operations are isolated to one user; recent mail dominates, with 82% of read queries for data younger than 16 days; and data loss is unacceptable.',
        'Options (Xu): a relational database (MySQL, PostgreSQL) can index headers and bodies, but it is tuned for small rows while an email often passes 100 KB with HTML, and search over BLOBs is slow. Object storage such as S3 suits backups but not marking as read, keyword search or threading. Gmail uses Bigtable, which is not open source; Cassandra could work, but no large provider is known to use it.',
        'What the store must provide, since at Gmail scale IOPS are the main constraint and providers build their own: a single column of a few MB, strong consistency, low disk I/O, high availability and fault tolerance, and easy incremental backups (Xu).',
        'Read and unread: a NoSQL store rejects WHERE is_read = false, because is_read is neither a partition nor a clustering key, and fetching a whole folder to filter in the application does not scale. Denormalize into read_emails and unread_emails, both keyed (user_id, folder_id) with email_id descending; marking an email read deletes it from unread_emails and inserts it into read_emails.',
        'Conversation threads: clients rebuild them from three headers, Message-Id, In-Reply-To (the parent’s Message-Id) and References (the IDs in the thread), with algorithms such as JWZ, once the messages in the chain are loaded (Xu).',
        'Decision: user-partitioned wide-column tables with denormalized read state and a single primary per mailbox, trading availability for consistency: during failover the mailbox is unavailable and sync pauses (Xu). Cost: application code must keep the duplicate tables in step, and mailboxes go briefly offline during failover.',
      ],
    },
    {
      name: 'Deep dive: deliverability',
      points: [
        'Sending is easy; landing in the inbox is hard. More than 50% of all email is spam (Statista, via Xu), so providers distrust new senders, and a new server with no reputation lands in spam folders.',
        'Dedicated IPs for sending, because providers are wary of IPs with no history. Classify email: send marketing and important mail from different IPs, or ISPs may mark all of it as promotional.',
        'Reputation: warm up new IPs slowly so that big providers such as Office365, Gmail and Yahoo Mail come to trust them; Amazon SES puts this at about 2 to 6 weeks. Ban spammers quickly, before they damage the servers’ reputation.',
        'Feedback loops with ISPs keep the complaint rate low and catch spam accounts: hard bounces (the address is invalid), soft bounces (temporary failures, such as a busy ISP) and complaints (the recipient clicked “report spam”) each go to their own queue and are handled separately.',
        'Authentication against phishing, which with pretexting made up 93% of breaches in Verizon’s 2018 report: SPF, DKIM and DMARC, which a Gmail header shows as PASS for a legitimate sender. SPF lists the servers allowed to send for a domain, DKIM signs each message with the domain’s key, and DMARC tells receivers what to do when checks fail (the mechanics are general practice, not in the books).',
        'Decision: dedicated, warmed-up IPs split by email class, ISP feedback loops with separate bounce and complaint queues, and SPF, DKIM and DMARC on every sending domain. Cost: weeks of warm-up before full volume, and good relationships with ISPs, which Xu says deliverability needs alongside domain knowledge.',
      ],
    },
    {
      name: 'Deep dive: search',
      points: [
        'Email search is not web search (Xu): its scope is the user’s own mailbox, results sort by attributes such as time, attachment, date range or unread status rather than relevance, and indexing must be near real-time and accurate. It is write-heavy, since every send, receive and delete reindexes while searches run only when a user presses the button.',
        'Option 1, Elasticsearch: documents are partitioned by user_id so a user’s mail sits on one node. Searches are synchronous; send, receive and delete events go through Kafka, which decouples the services that trigger reindexing from the jobs that perform it.',
        'Because every query names its user, this document-partitioned (local) index answers from one partition, with none of the scatter/gather a global search would need (DDIA ch. 6).',
        'Costs of Elasticsearch (Xu’s comparison): only partly scalable, two systems to run and two copies of the data that are hard to keep consistent, though the index can always be rebuilt from primary storage. It is easy to integrate, but at large scale it may need a dedicated team.',
        'Option 2, a native search engine in the datastore: one system and one copy of the data, easier to optimize for email, but a major engineering effort whose bottleneck is disk I/O, with petabytes added a day and accounts of over half a million emails. Its index uses an LSM tree, with new entries in an in-memory level 0 merged into disk levels sequentially (DDIA ch. 3), and keeps often-changing folder data apart from email data that rarely changes.',
        'Decision (Xu’s rule of thumb): Elasticsearch for a smaller email system; native search embedded in the database at Gmail or Outlook scale. Cost: Elasticsearch brings index lag and dual writes, and native search means building a search engine.',
      ],
    },
    {
      name: 'Scaling and multi-data-center availability',
      points: [
        'Users’ access patterns are independent of one another, so most components scale horizontally: shard by user_id and add machines (Xu).',
        'Multi-data center (Xu fig. 8.12): data is replicated across data centers, users talk to the one nearest them in the network, and during a network partition they reach their mail through another data center.',
        'With one primary per mailbox, a remote data center serves a mailbox only after its replica is promoted, so a partition costs a failover rather than split writes (our reading; Xu does not detail it).',
        'Queues absorb surges: scale SMTP outgoing workers and mail processing workers on queue depth, and rate-limit heavy senders at the load balancer (Xu’s step 2).',
        'Storage growth of ~2.2 EB a year: 82% of reads hit the last 16 days, so older mail can move to cheaper storage tiers (our suggestion), and an attachment sent to many recipients can be stored once by checking the object store before saving (Xu’s wrap-up), for example by content hash (general practice).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Recipient’s mail server down: the email waits in the outgoing queue and is retried with exponential backoff (Xu); after the retry window, the sender gets a bounce (general practice, not in the books).',
        'Invalid email goes to the error queue instead of blocking the outgoing queue, and invalid inbound mail is bounced at the SMTP connection.',
        'Metadata primary failure: the mailbox is unavailable until a replica is promoted (Xu). DDIA’s failover steps apply: detect the failure by timeout (its example is 30 s), promote the most up-to-date replica and reroute clients. With fully asynchronous replication the newest writes can be lost, so keep one follower synchronous (semi-synchronous, DDIA) to honor “never lose email”.',
        'Real-time server crash: clients lose their WebSockets and reconnect to another real-time server, or fall back to long polling; mail is already stored, so they fetch what they missed through the API.',
        'Data-center outage: users are served from another data center that holds replicas of their mail (Xu).',
        'Search index lost or out of sync: rebuild it from primary storage, or with Elasticsearch replay the reindexing events from Kafka (Xu).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Outgoing queue size and the age of its oldest message, which Xu watches closely: growth means failing recipient servers or too few workers.',
        'Deliverability: hard and soft bounce rates, complaint rate per sending IP, and SPF, DKIM and DMARC pass rates; a rising complaint rate on one IP pages someone before its reputation collapses.',
        'Inbound pipeline: incoming queue depth, time from SMTP acceptance to mailbox and to push, spam and virus detection rates, and acceptance-policy rejections.',
        'Storage: metadata p99 latency and IOPS per shard, failover count and duration, and the cache hit ratio for recent emails.',
        'Search: indexing lag from an email event to searchable, and search p99 latency.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: HTTP webmail with WebSocket push; web servers, real-time servers and SMTP workers decoupled by outgoing and incoming queues; user-partitioned wide-column metadata with denormalized read and unread tables and one primary per mailbox; attachments in S3; recent emails in Redis; Elasticsearch at smaller scale and native search at Gmail scale; dedicated, warmed-up IPs with feedback loops and SPF, DKIM and DMARC.',
        'Tradeoffs accepted: brief mailbox unavailability during failover, duplicated data (read and unread tables, the search index), asynchronous sending whose failures arrive later as bounces, and weeks of IP warm-up.',
        'Next steps (Xu): fault tolerance for node failures, network issues and event delays; compliance, such as GDPR for European users’ personal data, and legal intercept; security features like phishing protection, safe browsing, confidential mode and encryption; and storing an attachment sent to many recipients only once.',
      ],
    },
  ],
  summary:
    'An email service for 1 B users sends ~100 K emails/s and stores ~730 PB of metadata plus ~1,460 PB of attachments a year, so everything is distributed and partitioned by user. Webmail talks HTTPS to web servers and holds a WebSocket to stateful real-time servers. Sending is asynchronous: web servers validate and queue, and SMTP outgoing workers check spam and viruses, store the Sent copy and deliver over SMTP to the server named in the recipient’s MX records, retrying with backoff. Receiving runs SMTP servers, an incoming queue and mail processing workers, then pushes to online users. Metadata lives in user-partitioned wide-column tables with TIMEUUID clustering and denormalized read and unread tables, with one primary per mailbox, favoring consistency; attachments go to S3 and recent mail to Redis. Search is Elasticsearch partitioned by user at smaller scale and a native LSM-based index at Gmail scale. Deliverability needs dedicated, warmed-up IPs, bounce and complaint feedback loops, and SPF, DKIM and DMARC.',
};

export const practice = {
  prompt:
    'Design a large-scale email service like Gmail for 1 billion users: send and receive email with attachments, fetch mail and filter it by read or unread, search by subject, sender and body, and block spam and viruses.',
  stages: [
    {
      q: 'What do you clarify first, and which requirements drive the design?',
      sample:
        'The number of users (1 billion), the features (send and receive, fetch all emails, filter by read or unread, search by subject, sender and body, anti-spam and anti-virus), whether attachments are allowed (yes) and how clients connect (HTTP for webmail rather than SMTP, POP and IMAP). Authentication is out of scope. The key requirements are reliability, since email must never be lost, availability through replication across nodes, scalability as users and emails grow, and flexibility to add features the old protocols cannot support.',
      keywords: [
        ['billion', '1 billion'],
        ['search', 'filter'],
        ['spam', 'virus'],
        ['attachments', 'attachment'],
        ['http', 'webmail'],
        ['reliability', 'availability'],
      ],
    },
    {
      q: 'Estimate the sending rate and one year of metadata and attachment storage, stating your assumptions.',
      sample:
        'At 10 sent emails per user per day, 1 billion users send 10 billion emails a day, about 100 K per second if a day is rounded to 10^5 seconds, or about 116 K with 86,400. Each user receives 40 emails a day, so at 50 KB of metadata each that is 1 billion × 40 × 365 × 50 KB ≈ 730 PB a year. If 20% carry a 500 KB attachment, attachments add about 1,460 PB a year, roughly 2.2 EB in total or about 6 PB a day before replication.',
      keywords: [
        ['100 k', '100,000', 'per second'],
        ['730 pb', 'metadata'],
        ['1,460 pb', 'attachments'],
        ['pb', 'petabytes'],
        ['20%', 'assume'],
      ],
    },
    {
      q: 'What are the main APIs, and how do you model mailbox data so that folders, emails and read status are fast to query?',
      sample:
        'Webmail uses HTTP: POST /v1/messages to send, GET /v1/folders, GET /v1/folders/{id}/messages with pagination, and GET /v1/messages/{id}. Data is partitioned by user_id because almost every operation touches one user’s own mail: folders_by_user, emails_by_folder keyed by user and folder with a TIMEUUID email_id as the descending clustering key, and emails_by_user for full messages. A NoSQL store cannot filter on is_read, so read and unread emails are denormalized into two tables, and marking an email read moves it from one table to the other.',
      keywords: [
        ['post /v1/messages', 'post'],
        ['user_id', 'partition'],
        ['timeuuid', 'clustering'],
        ['denormalized', 'denormalization'],
        ['unread', 'read_emails'],
        ['nosql', 'wide column', 'cassandra'],
      ],
    },
    {
      q: 'Walk through what happens when a user on our service emails someone at another provider, and when the reply comes back.',
      sample:
        'Webmail sends the email over HTTPS to the load balancer, which rate-limits and forwards it to web servers that validate it, and it goes onto the outgoing queue with any large attachment stored in S3 by reference. SMTP outgoing workers pull it, check for spam and viruses, save it in the Sent folder and deliver it over SMTP to the server named in the recipient domain’s MX records, retrying with backoff if that server is down. The reply reaches our SMTP load balancer and SMTP servers, waits in the incoming queue, passes spam and virus checks in the mail processing workers and is stored; if our user is online, the real-time servers push it over WebSocket.',
      keywords: [
        ['outgoing queue', 'queue'],
        ['smtp', 'smtp outgoing'],
        ['spam', 'virus'],
        ['mx', 'dns'],
        ['incoming queue', 'mail processing'],
        ['websocket', 'real-time'],
      ],
    },
    {
      q: 'How do you make sure your outgoing email lands in inboxes rather than in spam folders?',
      sample:
        'Send from dedicated IP addresses, since providers distrust IPs with no history, and send marketing and important email from different IPs so one class does not taint the other. Warm new IPs up slowly, which takes about 2 to 6 weeks, and ban spammers quickly before they damage our reputation. Set up feedback loops with ISPs and handle hard bounces, soft bounces and complaints in separate queues to keep the complaint rate low. Authenticate every sending domain with SPF, DKIM and DMARC.',
      keywords: [
        ['dedicated ip', 'dedicated'],
        ['warm up', 'warming'],
        ['feedback loop', 'feedback'],
        ['bounce', 'bounces'],
        ['complaint', 'report spam'],
        ['spf', 'dkim', 'dmarc'],
      ],
    },
    {
      q: 'What do you trade for mailbox consistency and for search, and what happens when a recipient server, a database primary or a data center fails?',
      sample:
        'Each mailbox has a single primary, so during a failover the mailbox is unavailable and sync pauses: we choose consistency over availability because correctness matters for email. For search, Elasticsearch partitioned by user_id with Kafka-driven reindexing is fine at smaller scale but means two systems and two copies to keep in sync, so at Gmail scale a native search engine on an LSM tree is better. If a recipient server is down, the email waits in the outgoing queue and is retried with exponential backoff, and if a data center fails, users are served from another one that holds replicas.',
      keywords: [
        ['single primary', 'primary'],
        ['consistency', 'consistent'],
        ['elasticsearch', 'search'],
        ['lsm', 'native'],
        ['exponential backoff', 'retried', 'retry'],
        ['data center', 'replicas'],
      ],
    },
  ],
  summary:
    'I would partition everything by user. At 1 B users that is ~100 K sends/s, ~730 PB of metadata and ~1,460 PB of attachments a year. Webmail uses HTTPS to web servers and WebSocket to stateful real-time servers. Sending is queued: web servers validate, SMTP outgoing workers check spam and viruses, store the Sent copy and deliver to the MX-listed server with backoff retries, and invalid mail goes to an error queue. Receiving goes through SMTP servers, an incoming queue and mail processing workers, then pushes to online users. Metadata sits in user-partitioned wide-column tables with TIMEUUID ordering and separate read and unread tables, one primary per mailbox; attachments go to S3 and recent mail to Redis. Search is Elasticsearch by user at smaller scale and native LSM-based search at Gmail scale. Dedicated, warmed-up IPs, bounce and complaint feedback loops and SPF, DKIM and DMARC keep mail out of spam folders.',
};
