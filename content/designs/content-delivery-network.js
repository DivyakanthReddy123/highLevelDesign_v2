/** Design a content delivery network: the provider’s side, storage, auth and placement (Acing ch. 13). */
export const guided = {
  id: 'content-delivery-network',
  title: 'Design a Content Delivery Network (CDN)',
  category: 'media-files',
  difficulty: 'hard',
  tags: ['GeoDNS', 'signed URLs', 'origin pull', 'multipart upload', 'saga'],
  concepts: [
    'cdn',
    'dns-geodns',
    'api-gateway',
    'authn-authz',
    'signed-urls',
    'encryption-privacy',
    'object-storage',
    'replication',
    'saga-pattern',
    'cdn-invalidation',
    'slo-sla-error-budget',
  ],
  refs: [
    { src: 'acing', ch: 13 },
    { src: 'acing', ch: 13, sec: '13.3' },
    { src: 'acing', ch: 13, sec: '13.6' },
    { src: 'acing', ch: 4, sec: '4.11' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'We build the CDN itself, which Acing calls CDNService: a geographically distributed file storage service that replicates customers’ static files across its data centers and serves each user from the data center that can serve them fastest.',
        'Two kinds of client (Acing): customers are the sites and services that upload assets and point their users at the CDN; users are the clients that download those assets.',
        'Functional scope: authorized customers create directories, upload files of up to 10 GB and delete them; authorized users download files.',
        'Origin: each customer also gives the CDN a backup location, the origin, from which it can fetch an asset it does not have (Acing).',
        'Out of scope: content moderation, which belongs to the customers rather than the CDN provider (Acing), and the customers’ own sites and media processing (our scoping).',
      ],
    },
    {
      name: 'Advantages and disadvantages of a CDN',
      points: [
        'What customers buy (Acing): lower latency from a nearby data center, which also helps SEO because search engines penalize slow pages and high bounce rates; scalability without building it; lower unit costs from bulk discounts and economies of scale; higher throughput from extra hosts; and higher availability, since other data centers absorb outages and traffic spikes.',
        'When a CDN pays off: a company with several data centers usually already has a replicated shared object store that gives many of these benefits, so a CDN earns its keep when users are spread widely enough to need its larger network (Acing).',
        'What customers pay (Acing): an extra DNS lookup and point of failure; high unit costs at low traffic plus hidden per-GB transfer fees; and migrations that take months when a CDN lacks hosts near new users, misses its SLA or goes out of business.',
        'Risks (Acing): some countries or organizations block a CDN’s IPs; hosted JavaScript libraries can carry injected code; encrypting data at rest so the CDN cannot read it adds cost and latency; and the customer’s SLA now rests on the CDN’s, with outages fixed on the provider’s schedule.',
        'Acing’s example of rigid configuration: a CDN reads the User-Agent header and serves browsers WebP instead of the uploaded PNG or JPEG. A customer needing originals can override User-Agent (Chrome forbids it), ask for per-service settings (the CDN or the team that owns it may refuse), or proxy images through a backend, which forfeits the CDN’s latency benefit.',
        'What the provider takes from this: per-customer and per-service settings, strong access control, encryption options and a published SLA are features, because they answer exactly the drawbacks customers probe (our reading).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Scalable: petabytes of storage and terabytes of downloads a day (Acing).',
        'Highly available: four or five 9s, which allows about 53 or 5 minutes of downtime a year.',
        'Fast downloads: each file is served from the data center that can serve the requester fastest. Upload speed matters less: a file needs to be on only one data center before replication completes (Acing).',
        'Durable: a file must never be corrupted (Acing); replicas plus a stored hash per file let the service detect and replace a bad copy (the hash check is general practice, not in the books).',
        'Secure and private: files leave the data center, so only authorized users may upload or download them. Authorization also stops hotlinking, where another site uses a customer’s assets without permission, which costs the CDN money and may violate copyright (Acing).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Bandwidth (assumption within Acing’s “terabytes a day”): 100 TB of downloads a day ÷ 86,400 s ≈ 1.2 GB/s ≈ 9 Gbps on average, ~28 Gbps at an assumed 3× peak, spread across data centers.',
        'Requests: at an assumed 500 KB average download, 100 TB a day is 2 × 10^8 downloads, ≈ 2,300/s on average and ~7,000/s at peak. Each one needs a rate-limit check and a metadata lookup, so both services must sustain that rate plus a load update per download (our arithmetic).',
        'Storage: assume 1 PB of customer files. Acing’s simplest design copies every file to every data center, so 10 data centers (assumption) hold 10 PB; copying only the hottest 10% of bytes everywhere and three copies of the rest needs 0.1 × 10 + 0.9 × 3 = 3.7 PB (our arithmetic), the case for placement by demand.',
        'Metadata: at a 1 MB average file, 1 PB is 10^9 files; at ~500 B of metadata each (locations, owner, access control, hash, size, status), that is ~500 GB, so the metadata service is sharded (assumption).',
        'Uploads: a 10 GB file in 128 MB chunks is about 80 chunks, each retried on its own if it fails.',
      ],
    },
    {
      name: 'API',
      points: [
        'Acing describes the operations, not endpoints; these names are ours. Directories: POST /v1/customers/{customerId}/directories { path } → 201.',
        'Multipart upload: POST /v1/files { directory, name, size } → 201 { fileId, chunkSize }; PUT /v1/files/{fileId}/chunks/{n} → 200 for each 128 MB chunk; POST /v1/files/{fileId}/complete → 200, after which the metadata service marks the file ready for replication and download.',
        'Delete: DELETE /v1/files/{fileId} → 202, because removing every replica in every data center finishes asynchronously.',
        'Download: GET https://cdn.example.com/{customer}/{path}?secure={token} → 200 with the bytes; 302 back to the customer when the token has expired, so it can issue a new one; 403 when the token, IP or country is not allowed; 429 when the rate limit is exceeded.',
        'Keys: POST /v1/customers/{customerId}/keys/rotate → 200 { newKeyId, oldKeyExpiresAt }, which starts a rotation in which both keys stay valid until the old one expires.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'File identity: a file is its ID, not its name or content, because different users, or one user, can give different files the same name; files with identical content but different IDs are different files (Acing).',
        'File metadata (metadata service, in Redis and/or SQL): file_id, owner, directory, name, size, an MD5 or SHA hash, the storage hosts or cluster and the data centers holding it, chunk and replication status, access control, an encryption flag, retention and last access (Acing’s list; the field names are ours).',
        'Host metadata: each host’s data center, health status and current load, approximated as the sum of the sizes of the files it is serving (Acing).',
        'Customer configuration: secret keys (old and new during a rotation), the origin location, allowed referrers and per-service settings such as image-format conversion (our field names).',
        'Bytes: files go on the storage hosts’ file systems, never in a database, which handles large files poorly (Acing 4.2). Each file sits on several hosts (for example three), a large file may be split into blocks, and encryption keys live in a secrets management service.',
        'Logs: every request goes to a shared logging service, which feeds billing, analytics and the job that decides where files should live (Acing).',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Entry: the client uses the CDN’s domain; GeoDNS returns the address of the closest data center, where a load balancer hands the request to an API gateway host (Acing).',
        'The API gateway, in Acing’s API gateway–metadata–storage design, terminates SSL, authenticates and authorizes, calls the rate limiting service, logs to the shared logging service for analytics and billing, and caches frequently accessed files.',
        'The metadata service says which storage hosts and directories hold each asset and which to write to; the storage service holds the bytes; the secrets management service holds keys for assets encrypted at rest.',
        'On a miss, the gateway fetches the asset from the customer’s origin, stores it in the storage service and updates the metadata service (Acing).',
        'Simplest first version: replicate every file to every data center, so the metadata service need not track which data center holds what and no distribution job is needed. Cost: storage multiplies by the number of data centers (10× in our estimate).',
      ],
      diagram: `User ─► GeoDNS: closest data center ─► Load balancer ─► API gateway
                      SSL termination, token check, cache of hot files
                                                           │
   ┌───────────────┬───────────────┬───────────────┬───────┴───────┐
   ▼               ▼               ▼               ▼               ▼
Rate limiting   Metadata        Storage         Secrets         Logging
service         service         service         management      service
                hosts, load,    files on ~3     asset keys      billing,
                ACLs, chunks    hosts’ disks                    analytics
on a miss: Customer origin ─fetch─► API gateway ─store─► Storage + metadata`,
    },
    {
      name: 'Deep dive: token authentication and key rotation',
      points: [
        'Tokens rather than cookies (Acing): tokens use less memory, can come from third-party services with more security expertise, allow fine-grained access control, and can restrict a requester to allowed IP addresses or user accounts.',
        'Issuing (Acing): the CDN gives each customer a secret key and an SDK. (1) The user authenticates with the customer app; (2) the app uses the SDK to build an access token from the secret key, the CDN URL it covers, an expiry, the referrer, allowed IP ranges and allowed countries; (3) the app stores the token, optionally encrypted, and returns it.',
        'Using (Acing): (4) each GET for an asset carries the token, which is URL signing (for example ?secure=DMF1ucDxtHCxwYQ), and the CDN checks it against the asset and the user’s IP and country. An expired token gets a 302 to the customer, which issues a new one and redirects the user back. Referrer checks are only a convenience, because clients can spoof the header.',
        'Logout (Acing): (5) the customer app destroys the token. Asynchronous deletion is lost if the app host dies, so accept a few surviving tokens, publish a deletion event to Kafka for a consumer cluster that deletes tokens on the CDN, or delete synchronously and return 500 so the client retries; rare logouts can afford that latency.',
        'Key rotation (Acing): rotate each customer’s key on a schedule, with a window in which old and new keys both work while the new key spreads through the customer’s systems; after the set expiry the old key fails. If a key is known stolen, rotate it and give the old key a short expiry.',
        'Decision: token auth with URL signing, token deletion through Kafka and scheduled key rotation. Cost: a token check on every download, tokens that stay usable until expiry if a deletion is lost, and key distribution work for every customer.',
      ],
    },
    {
      name: 'Deep dive: the storage service',
      points: [
        'The storage service is a cluster of hosts that keep files on their file systems, each file on several hosts (for example three) for availability and durability, with availability monitoring and a failover process that updates the metadata service and provisions replacement nodes (Acing).',
        'In-cluster manager: a distributed file system such as HDFS, with ZooKeeper handling leader election and the map of files to leaders and followers. It is a highly sophisticated component that must itself be reliable, scalable and fast (Acing).',
        'Out-cluster manager: small independent clusters of three or more nodes spread over several data centers. The metadata service finds a file’s cluster and reads or writes through a randomly chosen node, which replicates to the others, so no leader election is needed, but the manager must map files to clusters (Acing).',
        'Acing’s comparison: the in-cluster manager assigns files to individual nodes, knows every node, watches heartbeats and handles nodes dying or joining, and the metadata service never calls it. The out-cluster manager is called by the metadata service, assigns files only to clusters, tracks each cluster’s health and utilization, and stops placing files on full clusters. In practice it is not really simpler.',
        'Small files (general practice, not in the books): HDFS’s NameNode keeps every file and block object in memory, about 150 B each, so a billion files needs hundreds of GB of NameNode heap. HDFS suits large files better than a CDN’s many small images.',
        'Decision: out-cluster, because billions of small files across many data centers favor small self-managing clusters, with placement kept in the metadata service. Cost: we build cluster health, utilization and overheated-cluster handling ourselves, and the metadata service sits on every placement decision.',
      ],
    },
    {
      name: 'Deep dive: downloads, misses and encryption at rest',
      points: [
        'Choosing a host (Acing): the metadata service knows which storage hosts hold the file, including hosts in other data centers, since replication takes time; each host’s current load and health; and the file’s ownership, access control and hash.',
        'Download steps (Acing): (1) check the client’s rate limit; (2) ask the metadata service for the hosts holding the asset; (3) pick a host and stream the asset; (4) add the asset’s size to that host’s load, in parallel with step 3 when the size is already recorded.',
        'The load update can be asynchronous. If the gateway host dies mid-update, either accept the loss, so the user’s usage and the host’s load are briefly under-counted, or publish the update to Kafka for the metadata service or a consumer cluster to apply (Acing).',
        'Miss: the asset may be gone because its retention period (months or years, possibly counted from last access) passed, because an earlier upload silently failed when storage ran out, or through other errors. The gateway fetches it from the origin, returns it to the user and, in parallel, stores it and updates the metadata (Acing).',
        'Encryption at rest (Acing): a gateway host authenticates with the secrets management service at startup and keeps the token. To serve an encrypted asset it fetches the asset’s key and the encrypted asset (block by block if large) and decrypts it; on a miss it generates a random key, encrypts the origin copy, and stores the asset and the key, in parallel.',
        'Decision: metadata-driven host selection with load updates through Kafka, origin pull on a miss and decryption at the gateway. Cost: a metadata lookup on every download (cache hot entries), load figures that lag reality, a slow first request after each miss, and gateway CPU for decryption.',
      ],
    },
    {
      name: 'Deep dive: uploads and deletes',
      points: [
        'Duplicate content (Acing): keeping one copy of identical files from different owners saves space but needs a layer that manages groups of owners. Identical files are assumed to be a small fraction, so store them separately at first and revisit when total storage grows large.',
        'Multipart upload (Acing): split a file into fixed chunks, for example 128 MB, and upload each like an independent file, starting with a message that carries the user ID, file name, size and chunk number.',
        'The storage host allocates a disk address range for the file and writes each chunk in place; the metadata service tracks finished chunks and marks the file ready for replication and download after the last one. A failed chunk is re-sent alone, and downloads can work the same way (Acing).',
        'Abandoned uploads: chunks of files that were never completed waste space, so a cron or batch ETL job deletes them periodically. Further options are client-chosen chunk sizes and replicating while uploading, which adds complexity and is unlikely to be needed (Acing).',
        'Changes across data centers (Acing): a single leader data center that applies each add, update or delete and propagates it, adequate when changes need not appear everywhere at once; multi-leader approaches, for which Acing points to DDIA; or locking the file in every data center, changing it everywhere and unlocking. Each way, the frontend records in the metadata service where the file is available.',
        'Decision: separate copies, 128 MB multipart uploads with a cleanup job, and a single leader data center for writes. Cost: duplicate bytes, one more job to run, and other data centers seeing a change only after it propagates.',
      ],
    },
    {
      name: 'Deep dive: placing and moving files',
      points: [
        'Not every file belongs everywhere (Acing): some are used mostly in one region, such as audio or text in a regional language, so copy a file to a data center only when, say, last month’s requests or users there justify it; a file kept in fewer data centers then needs replicas inside each one for fault tolerance.',
        'Rebalancing batch job (Acing): hourly or daily, read the last period’s download logs, count requests per file, set each file’s number of storage hosts to meet demand, and turn that into a map of files to add to or delete from each node, then shuffle. For real-time syncing, the metadata service can analyze locations and access continuously.',
        'Order of operations (Acing): the metadata service records a new location only after the storage service confirms the write, and old copies are deleted only after the new ones exist, so no reader is sent to a location that is not ready, and a failed move leaves the old copy serving.',
        'Saga (Acing): in the choreography version the shuffling job publishes a move event; storage writes the new copies and publishes to a metadata topic; the metadata service updates locations and publishes to a file deletion topic; storage deletes the old copies. In the orchestration version the metadata service consumes the move event and drives storage through creation, response and deletion topics.',
        'Transaction types (Acing): every step before the deletion is compensable, and the deletion is the pivot because it is irreversible. With soft deletes, marking now and hard-deleting periodically, every step becomes compensable.',
        'Decision: demand-based placement by a periodic job, executed as an orchestration saga led by the metadata service, which already owns file locations, with soft deletes. Cost: a hot file reaches a new region only after the next run, moves need temporary extra storage, and the saga’s topics and states add operational work.',
      ],
    },
    {
      name: 'Cache invalidation',
      points: [
        'A CDN serves static files, so invalidation is much less of a concern than for a database cache (Acing).',
        'Fingerprinting (Acing 4.11): give each new version a new identifier, such as a version number, a file name like style.b3d716.css or a query-string hash like image.png?hash=a3db6e, so caches can keep every version with a long max-age and the immutable cache-control option, and never need to recheck with the origin.',
        'Dependent files: HTML, CSS and JavaScript deployed together must match. Giving them the same max-age is not enough, because a browser fetches them seconds apart and can straddle a deployment; fingerprinted names inside the HTML guarantee a matching set (Acing).',
        'Replaced or deleted files still need a way out of caches: Acing calls for a system that monitors caches for stale files and can take high traffic, and a customer-facing purge that removes a path from the gateway caches in every data center is the usual tool (general practice, not in the books).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Storage host failure: each file has copies on about three hosts; availability monitoring detects the dead host, failover updates the metadata service, and a replacement node is provisioned (Acing).',
        'Data center outage: GeoDNS returns the address of another data center, and traffic spikes can likewise be redirected and balanced across data centers (Acing).',
        'Missing or corrupt asset: fetch it again from the customer’s origin and re-store it; checking the stored hash on reads catches corruption (the check is general practice, not in the books).',
        'Interrupted transfers: a failed chunk is retried alone, and the periodic cleanup job removes uploads that were abandoned.',
        'Lost asynchronous updates: load updates and token deletions that die with a gateway or app host are either tolerated or made durable through Kafka; synchronous logout trades latency for certainty (Acing).',
        'Failed moves: because metadata changes only after storage confirms, and deletion comes last and is soft, a failed rebalancing step leaves files readable at their old locations.',
      ],
    },
    {
      name: 'Logging, monitoring and alerting',
      points: [
        'Upload state: uploaders must be able to see whether each file’s upload is in progress, completed or failed (Acing).',
        'CDN misses: log every miss and raise low-urgency alerts on them (Acing). A rising miss rate points at retention, replication or storage problems, and every miss also loads the customer’s origin (our note).',
        'Request rates: the frontend logs request rates per file to the shared logging service, the same data that drives the rebalancing job and billing (Acing).',
        'Abuse: monitor for unusual or malicious activity, such as bursts of failed token checks or downloads from disallowed regions (Acing; the examples are ours).',
        'Service health (general practice, not in the books): time to first byte per region, hit ratio of the gateway caches, storage utilization per cluster, replication lag between data centers, and availability against the four-to-five-9s target.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: GeoDNS to the closest data center; an API gateway for SSL, tokens, rate limits, logging and hot-file caching; a metadata service that maps files to hosts and tracks load; files on host disks in small out-cluster groups; origin pull on a miss; URL signing with key rotation; multipart uploads; demand-based placement moved by sagas; fingerprinted names.',
        'Tradeoffs accepted: a metadata lookup on every download, slow first requests after a miss, identical files stored separately, and changes that reach other data centers only after propagation.',
        'Playing media before it fully downloads (Acing 13.9): split a media file into smaller files with sequence numbers plus a metadata file listing their order and count, so a client-side player can fetch them in sequence and assemble a partial version as it plays.',
        'Next steps (Acing’s list): deduplicating identical files once storage is large, replicating chunks during upload so files are available sooner, client-chosen chunk sizes, and other video streaming optimizations.',
      ],
    },
  ],
  summary:
    'A CDN provider stores customers’ static files, up to 10 GB each, across many data centers and serves each user from the fastest one, at petabytes stored, terabytes downloaded a day (~9 Gbps at an assumed 100 TB) and four to five 9s. GeoDNS picks the closest data center, where an API gateway terminates SSL, checks the signed URL’s token (built by the customer’s SDK from its secret key with an expiry, allowed IPs and countries), applies rate limits, logs for billing and caches hot files. A metadata service maps file IDs to the hosts holding them and tracks host load and health; the gateway streams from a lightly loaded host, and on a miss pulls the file from the customer’s origin while storing it. Files sit on host disks in small out-cluster groups with about three copies, uploads go in 128 MB chunks, and a periodic job uses download logs to place files where demand is, moving them with a saga that updates metadata only after writes succeed and deletes old copies last.',
};

export const practice = {
  prompt:
    'Design a content delivery network (CDN) service that other companies use to serve static files to users worldwide. Customers create directories and upload files of up to 10 GB, authorized users download them from the fastest data center, and the service must hold petabytes, serve terabytes a day and offer four to five 9s of availability.',
  stages: [
    {
      q: 'What do you clarify first, and which advantages and drawbacks of a CDN shape the requirements?',
      sample:
        'Who the actors are: customers, the sites that upload assets, and users, the clients that download them; the functions are creating directories, uploading files up to 10 GB and downloading them, while content moderation stays with the customers. Customers buy lower latency, scalability, lower unit costs, higher throughput and availability, so the service must scale to petabytes, offer four or five 9s and serve each file from the fastest data center. They also pay with an extra DNS lookup and point of failure, per-GB fees, costly migrations and security concerns, so we need tight access control, encryption options and per-service configuration, unlike Acing’s example of a CDN that converts every image to WebP.',
      keywords: [
        ['customer', 'customers'],
        ['10 gb', 'upload'],
        ['latency', 'fastest'],
        ['availability', 'nines'],
        ['migration', 'migrations', 'cost'],
        ['webp', 'configuration'],
      ],
    },
    {
      q: 'Estimate download bandwidth, request rate and storage, and say what drives the storage cost.',
      sample:
        'Assuming 100 TB of downloads a day, that is about 1.2 GB/s, roughly 9 Gbps on average and near 28 Gbps at a 3× peak, spread across data centers. At a 500 KB average object that is about 2,300 downloads per second, each needing a rate-limit check and a metadata lookup. With 1 PB of customer files, copying everything to all 10 data centers costs 10 PB, while copying only the hottest tenth of the bytes everywhere and keeping three copies of the rest needs about 3.7 PB, which is why placement should follow demand.',
      keywords: [
        ['gbps', 'gb/s'],
        ['2,300', 'per second'],
        ['pb', 'petabyte'],
        ['10 pb', '3.7 pb'],
        ['copies', 'copy', 'replica'],
      ],
    },
    {
      q: 'What APIs does the CDN expose, and what does the metadata service store?',
      sample:
        'Customers create directories, upload files in 128 MB chunks with an initiate, a per-chunk and a complete call, and delete files; users download with a GET on a signed URL whose token the CDN checks. Files are identified by ID rather than name, and the metadata service keeps, in Redis or SQL, each file’s owner and access control, size and hash, the storage hosts and data centers that hold it, its chunk and replication status and whether it is encrypted. It also tracks each host’s health and current load, the sum of the sizes of the files it is serving, so the gateway can pick a host.',
      keywords: [
        ['chunk', 'multipart'],
        ['signed url', 'token'],
        ['file id', 'id'],
        ['metadata service', 'metadata'],
        ['load', 'health'],
        ['redis', 'sql'],
      ],
    },
    {
      q: 'Walk through a download, both when the CDN has the file and when it does not.',
      sample:
        'GeoDNS returns the nearest data center, whose load balancer passes the request to an API gateway that terminates SSL, checks the token and the rate limit and logs the request. The gateway asks the metadata service which storage hosts hold the file, streams it from a lightly loaded one and updates that host’s load, asynchronously through Kafka if needed. On a miss, caused by retention or an earlier error, it fetches the file from the customer’s origin, returns it to the user and in parallel stores it and updates the metadata. Encrypted assets also need a key from the secrets management service before decryption.',
      keywords: [
        ['geodns', 'dns'],
        ['api gateway', 'gateway'],
        ['rate limit', 'rate limiting'],
        'metadata',
        'origin',
        ['secrets management', 'encryption', 'decryption'],
      ],
    },
    {
      q: 'How do authentication, authorization and key rotation work for CDN assets?',
      sample:
        'The CDN gives each customer a secret key and an SDK. After the customer app authenticates a user, it generates an access token from the secret key, the CDN URL, an expiry, the referrer, allowed IP ranges and allowed countries, and each GET is signed with it as a query parameter, so the CDN can verify the token, the asset, and the user’s IP or country before serving. An expired token gets a 302 back to the customer for a fresh one, a referrer check alone is spoofable, and logout destroys the token. Keys are rotated with an overlap in which old and new keys both work, and a stolen key gets a short expiry.',
      keywords: [
        ['secret key', 'key'],
        ['token', 'access token'],
        ['expiry', 'expired'],
        ['302', 'redirect'],
        ['referrer', 'spoof', 'spoofable'],
        ['rotation', 'rotate', 'rotated'],
      ],
    },
    {
      q: 'How do you store and move files reliably, and what happens when hosts or data centers fail?',
      sample:
        'Files live on host file systems, not in a database, with each file replicated to about three hosts; an in-cluster manager such as HDFS with ZooKeeper manages every node, while an out-cluster manager only maps files to small self-managing clusters and tracks their health and utilization. A periodic batch job reads download logs and moves files to where demand is, using a saga in which the metadata service records new locations only after the storage writes succeed and old copies are soft-deleted last. A failed host triggers failover and a replacement node, GeoDNS routes around a lost data center, a missing file is fetched from the origin, and a broken upload resumes from its failed chunk.',
      keywords: [
        ['in cluster', 'out cluster'],
        ['replicated', 'replica', 'three hosts'],
        'saga',
        ['batch job', 'rebalancing', 'download logs'],
        ['geodns', 'data center'],
        ['origin', 'chunk'],
      ],
    },
  ],
  summary:
    'I would build the CDN as an API gateway, metadata and storage system across many data centers. GeoDNS sends each user to the closest one; the gateway terminates SSL, verifies the signed URL’s token (made by the customer’s SDK from its secret key with an expiry, allowed IPs and countries), applies rate limits, logs for billing and caches hot files. The metadata service maps file IDs to storage hosts and tracks their load and health, so the gateway streams from a lightly loaded host, and on a miss pulls the file from the customer’s origin while storing it. Files sit on host disks with about three copies, uploads go in 128 MB chunks, and a periodic job places files by demand, moving them with a saga. Keys rotate with an overlap, and fingerprinted names make invalidation simple.',
};
