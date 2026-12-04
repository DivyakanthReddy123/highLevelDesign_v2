/** Design Google Drive: file storage, sync and notifications (Xu Vol. 1 ch. 15, DDIA ch. 5 and 7). */
export const guided = {
  id: 'google-drive',
  title: 'Design Google Drive',
  category: 'media-files',
  difficulty: 'hard',
  tags: ['block storage', 'delta sync', 'sync conflicts', 'long polling', 'deduplication'],
  concepts: [
    'back-of-envelope',
    'object-storage',
    'data-modeling',
    'acid-transactions',
    'consistency-models',
    'cache-invalidation',
    'conflict-resolution',
    'realtime-delivery',
    'multi-region-dr',
    'encryption-privacy',
    'vertical-horizontal-scaling',
  ],
  refs: [
    { src: 'xu1', ch: 15 },
    { src: 'ddia', ch: 5, sec: 'Use Cases for Multi-Leader Replication' },
    { src: 'ddia', ch: 5, sec: 'Handling Write Conflicts' },
    { src: 'ddia', ch: 7, sec: 'The Meaning of ACID' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Core features (Xu): upload and download files, sync files across devices, and notifications, on both web and mobile. Any file type, files of 10 GB or less, and stored files must be encrypted.',
        'Adding a file is as simple as dragging it into Drive, and a file added on one device appears automatically on the user’s other devices.',
        'Users can see a file’s revisions, share files with friends, family and coworkers, and get a notification when a file is edited, deleted or shared with them.',
        'Users: 50 M signed-up users, 10 M of them active daily.',
        'Out of scope: Google Docs-style editing, where several people change one document at the same time; Xu points to differential synchronization for that problem.',
        'Drive is storage plus synchronization: the same file lives on several devices, each of which may change it while offline, which is what makes the design interesting.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Reliability: for a storage system, data loss is unacceptable (Xu).',
        'Fast sync: if syncing takes too long, users become impatient and abandon the product.',
        'Low bandwidth: needless transfers anger users, especially on mobile data plans, so send only what changed, compressed.',
        'Strong consistency for metadata: a file must never look different on different clients at the same time (Xu’s deep dive).',
        'Scalability and high availability: handle high traffic, and keep working when some servers are offline, slow or behind network errors.',
        'Security: every API requires authentication and uses HTTPS, and blocks are encrypted before they reach storage.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Assumptions (Xu): 50 M signed-up users and 10 M DAU, 10 GB of free space each, 2 uploads per active user per day averaging 500 KB, and a 1:1 read-to-write ratio.',
        'Allocated space: 50 M × 10 GB = 500 PB (Xu). That is the quota ceiling, not usage; real usage depends on how full accounts get.',
        'Upload QPS: 10 M × 2 ÷ 86,400 s ≈ 230/s. Xu prints ~240, but 20 M ÷ 86,400 is 231. At 2× for peak, ≈ 460/s (Xu: 480); downloads match at 1:1.',
        'New data (our arithmetic from Xu’s numbers): 10 M × 2 × 500 KB = 10 TB/day, ~3.7 PB a year before versions and cross-region replicas.',
        'Bandwidth: 230 uploads/s × 500 KB ≈ 115 MB/s ≈ 0.9 Gbps in each direction on average; delta sync and compression cut the cost of edits further.',
        'Notification connections (assumption: all 10 M daily users online at once): at over 1 M open connections per machine, Dropbox’s 2012 figure, that is ~10 notification servers plus spare capacity for failover.',
      ],
    },
    {
      name: 'API',
      points: [
        'Upload, two types (Xu): a simple upload for small files, and a resumable upload for large files or flaky networks, e.g. POST https://api.example.com/files/upload?uploadType=resumable with the local file as data.',
        'A resumable upload takes three steps: send an initial request to get the resumable URL, upload the data while monitoring the upload state, and resume from where it stopped if the transfer is interrupted.',
        'Download: GET /files/download with { path: /recipes/soup/best_soup.txt }. Revisions: GET /files/list_revisions with { path, limit: 20 } returns at most limit revisions of the file.',
        'Changes: GET /v1/changes?cursor={c} → { changes[], nextCursor } returns the metadata changed since the client’s last sync, called after a notification or a reconnect. Xu describes fetching the metadata of the changes; the cursor is general practice, not in the books.',
        'Every API requires user authentication and runs over HTTPS, so SSL/TLS protects data between clients and servers (Xu).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'user (user_id, username, email, profile photo) and device (device_id, user_id, push_id for mobile push notifications): one user has many devices, and each device syncs on its own.',
        'namespace: the root directory of a user. As in the single-server design, a file or folder is identified by its namespace plus its relative path.',
        'file: everything about the latest version of a file, e.g. file_id, namespace_id, relative_path, file_name, is_directory, latest_version, checksum and last_modified.',
        'file_version: one row per revision (file_id, version_number, device_id, created_at); existing rows are read-only, which keeps the revision history intact. block: (block_id, the block’s hash; file_version_id; block_order), so any version is rebuilt by joining its blocks in order (Xu).',
        'Store: a relational database, chosen for ACID (next deep dives), replicated and sharded. Shard by user or namespace so one user’s file, version and block rows commit on one shard (the key is general practice; Xu says only to replicate and shard). Block bytes live in cloud storage as objects named by hash; the database holds metadata only.',
        'A metadata cache in front of the database holds hot rows such as each namespace’s files and latest versions, and is invalidated on every write.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Start on one server (Xu): an Apache web server, a MySQL database for users, logins and file metadata, and a drive/ directory with 1 TB of space and one subdirectory per namespace.',
        'Scale out when the alerts start: with only 10 MB of space left, shard file storage by user_id; to stop worrying about losing a storage server, move files to Amazon S3, which replicates within a region and across regions; add a load balancer and more web servers; move the metadata DB off the server with replication and sharding.',
        'Final components (Xu): block servers that split files into blocks and upload them; cloud storage for the blocks; cold storage for inactive data; a load balancer; API servers for everything except moving file bytes (authentication, profiles, metadata); the metadata database and cache; a notification service; and an offline backup queue.',
        'The notification service is a publisher/subscriber system that tells relevant clients when a file is added, edited or removed elsewhere, so they pull the latest changes; the offline backup queue keeps those changes for clients that are offline until they reconnect.',
        'Two flows: managing file metadata (API servers, metadata DB and cache) and syncing file contents (block servers and cloud storage), tied together by notifications.',
      ],
      diagram: `Client ─file─► Block servers ─compressed, encrypted blocks─► Cloud storage
  │                                                                │
  │ metadata                               Cold storage ◄─inactive─┤
  ▼                                                                │
 LB ─► API servers ◄────────── upload completion callback ─────────┘
         │            │ file added, edited, shared
         ▼            ▼
  Metadata cache  Notification service ─long poll─► other clients
         │ miss            │ client offline
         ▼                 ▼
  Metadata DB     Offline backup queue ─on reconnect─► client`,
    },
    {
      name: 'Deep dive: block servers and delta sync',
      points: [
        'Sending a whole large file on every edit wastes bandwidth, so block servers apply two optimizations (Xu): delta sync, which transfers only the modified blocks using a sync algorithm such as rsync’s, and compression chosen by file type, such as gzip or bzip2 for text and other algorithms for images and video.',
        'New file: split it into blocks of at most 4 MB, the maximum Dropbox uses; compress each block; encrypt it; and upload it to cloud storage as an independent object. The metadata DB records each block’s hash, and a file is rebuilt by joining its blocks in a set order.',
        'Edit: if a user changes block 2 and block 5 of a file, only those two blocks are uploaded, and the new file version points to the unchanged blocks plus the two new ones.',
        'The saving (our arithmetic): a 1 GB file is about 250 blocks of 4 MB, so a small change in the middle uploads one ~4 MB block instead of 1 GB, roughly 250× less traffic.',
        'Fixed-size blocks have a weak spot: inserting bytes near the start shifts every later boundary, so every later block looks changed. Rolling checksums of the kind rsync uses, or content-defined chunk boundaries, find unchanged data at new offsets (general practice, not in the books).',
        'Decision: 4 MB blocks, compressed and then encrypted on block servers, with delta sync. Cost: block servers must process every uploaded byte, and each file crosses the network twice, from client to block servers and from block servers to cloud storage.',
      ],
    },
    {
      name: 'Deep dive: strong consistency for metadata',
      points: [
        'The requirement: strong consistency by default, because it is unacceptable for a file to be shown differently by different clients at the same time (Xu).',
        'Caches are eventually consistent by default, so their replicas may disagree. To keep them strong, cache replicas must stay consistent with the master, and every database write must invalidate the cached entry so cache and database hold the same value.',
        'A relational database provides ACID (atomicity, consistency, isolation, durability) natively; NoSQL databases generally do not by default, so ACID would have to be written into the sync logic. Xu therefore chooses a relational database.',
        'What a transaction buys here: inserting a file_version row and its block rows and advancing file.latest_version commit together, so a reader sees the old version or the new one, never a version with half its blocks.',
        'Concurrent edits race on latest_version; a conditional update such as UPDATE file SET latest_version = v + 1 WHERE id = f AND latest_version = v lets the first commit win and tells the second it conflicted, which is exactly Xu’s first-processed-wins rule (the SQL is general practice, not in the books).',
        'Decision: a relational metadata DB with ACID transactions, replicated and sharded, behind a cache invalidated on write. Cost: writes to one file are serialized, operations spanning two shards (moving or sharing across users) lose single-shard transactions, and a missed invalidation shows users a stale folder.',
      ],
    },
    {
      name: 'Upload and download flows',
      points: [
        'An upload sends two requests in parallel from client 1 (Xu): one adds the file’s metadata, the other uploads its content.',
        'Metadata: (1) client 1 asks to add the new file; (2) API servers store its metadata in the metadata DB with upload status pending; (3) they tell the notification service that a file is being added; (4) it tells the relevant clients, such as client 2, that a file is being uploaded.',
        'Content: (2.1) client 1 uploads the file to block servers; (2.2) they chunk, compress and encrypt it and upload the blocks to cloud storage; (2.3) cloud storage triggers an upload completion callback to the API servers; (2.4) the status becomes uploaded; (2.5, 2.6) the notification service tells client 2 the file is fully uploaded. Editing a file follows the same flow.',
        'Download starts when a file changes elsewhere: an online client hears about it from the notification service, and an offline client finds the changes kept for it and pulls them once it is back online.',
        'Download steps: the client asks the API servers for the metadata of the changes, which they read from the metadata DB; it then asks block servers for the new blocks, which fetch them from cloud storage; finally the client rebuilds the file, downloading only the blocks it does not already have.',
        'The pending status lets other devices show the file as arriving; a file stuck in pending because its callback never came can be retried or cleaned up by a periodic job (general practice, not in the books).',
      ],
      diagram: `Client 1      API servers    Notification     Block servers   Cloud storage
   │               │               │                │               │
   ├─1 metadata───►│ 2 pending     │                │               │
   │               ├──3 notify────►│ 4 client 2     │               │
   ├───────────────┼───────────────┼───2.1 file────►│               │
   │               │               │                ├─2.2 blocks───►│
   │               │◄──────────────┼──2.3 callback──┼───────────────┤
   │               │ 2.4 uploaded  │                │               │
   │               ├─2.5 notify───►│ 2.6 client 2   │               │`,
    },
    {
      name: 'Deep dive: sync conflicts',
      points: [
        'A sync conflict happens when two users, or two devices, modify the same file or folder at the same time (Xu).',
        'Xu’s rule: the version processed first wins, and the version processed later receives a conflict. If user 1’s update is processed first, it goes through and user 2 gets the conflict.',
        'Resolution: the system shows user 2 both copies, their local copy and the latest version from the server, and user 2 merges them or overrides one with the other.',
        'Why conflicts cannot be avoided: every device edits its own local copy and syncs later, perhaps after hours offline. DDIA describes this as multi-leader replication taken to the extreme: each device is a leader, and the network between them is extremely unreliable.',
        'DDIA’s options: last write wins, which is simple but silently loses data, unacceptable here; merging values automatically; or recording the conflict and letting application code or the user resolve it later, when the data is read. Xu’s rule is the last kind: keep both versions and ask the user.',
        'Decision: first processed wins, enforced by the version check on commit, and the losing client keeps both copies. Cost: users resolve conflicts by hand, and true simultaneous editing, as in Google Docs, needs different algorithms such as differential synchronization.',
      ],
    },
    {
      name: 'Deep dive: the notification service',
      points: [
        'Purpose: every local change must reach the user’s other clients to keep files consistent and reduce conflicts, so the notification service sends data to clients as events happen (Xu).',
        'Options: long polling, which Dropbox uses, or WebSocket, a persistent connection with bidirectional communication.',
        'Xu picks long polling for two reasons: communication is one-way, since the server tells clients about file changes but not the reverse, and notifications are infrequent with no bursts of data. WebSocket suits real-time bidirectional traffic such as chat.',
        'Mechanics: each client keeps a long-poll connection to the notification service. When a change is detected, the connection closes with a response, and the client then calls the metadata servers to download the latest changes. After a response, or when the connection times out, the client immediately sends a new long-poll request.',
        'Capacity: Dropbox reported over 1 M open connections per machine in 2012, so the number of servers is set by connections held, not by notifications sent.',
        'Decision: long polling. Cost: every notification is followed by a separate metadata fetch, every online client holds a connection open, and when a server dies all its clients reconnect at once (failure handling).',
      ],
    },
    {
      name: 'Deep dive: saving storage space',
      points: [
        'Version history multiplies storage: to support revisions and reliability, several versions of a file are stored, across several data centers, so frequent backups of every revision fill space quickly (Xu).',
        'De-duplicate blocks: two blocks are identical if they have the same hash, so eliminating redundant blocks at the account level is an easy saving.',
        'Limit versions: set a maximum number of stored versions; once it is reached, the oldest version is replaced by the new one.',
        'Keep valuable versions only: a heavily edited document can be saved over 1,000 times within a short period, so save fewer versions, give more weight to recent ones, and find the right number by experiment.',
        'Cold storage: data not touched for months or years moves to cold storage such as Amazon S3 Glacier, which is much cheaper than S3.',
        'Decision: account-level block dedup, a version cap weighted toward recent versions, and cold storage for inactive files. Cost: a shared block can be deleted only when no version still uses it, which needs reference counting (general practice, not in the books); capped history loses old revisions; and cold data is slow to read back.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Metadata DB first: every upload, edit, sync and revision list runs ACID transactions against it. Shard by user or namespace, add replicas for reads, and cache hot metadata, invalidating on write.',
        'Block servers do the heavy lifting (chunk, compress, encrypt) but keep no state, so add servers behind the load balancer. At ~115 MB/s of average uploads the fleet is small today and grows linearly with traffic.',
        'Notification servers are bound by open connections, not CPU: at about 1 M long polls per machine, 10× the users means ~100 machines, and spreading out reconnections matters more than raw capacity.',
        'Storage at 10×: ~100 TB/day of new data before versions and replication (our arithmetic); deduplication, version caps and cold storage keep the bill in check.',
        'Shared folders cut across user shards, so a change in a shared namespace must notify every member’s devices, and permission checks may read another user’s shard (general practice, not in the books).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Load balancer: the secondary becomes active and picks up the traffic. Load balancers watch each other with heartbeats, and one that has not sent a heartbeat for some time is considered failed (Xu).',
        'Block server: other servers pick up its unfinished or pending jobs. API server: stateless, so the load balancer redirects its traffic to other API servers.',
        'Cloud storage: S3 buckets are replicated in several regions, so a file unavailable in one region is fetched from another.',
        'Metadata cache: replicated several times, so reads go to other nodes while a new server replaces the failed one. Metadata DB: if the master is down, promote a slave to master and bring up a new slave; if a slave is down, read from another slave and replace it.',
        'Notification service: each server holds a huge number of long polls, so when one goes down all its clients must reconnect to other servers, and even a server that can hold many connections cannot accept all of them at once, so reconnecting is slow. Spread retries with random jitter so the survivors are not overwhelmed (jitter is general practice, not in the books).',
        'Offline backup queue: queues are replicated; if one fails, its consumers may need to re-subscribe to the backup queue.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Sync latency: time from a change committed on one device to its arrival on another, p50 and p99, the user-visible measure of fast sync (general practice, not in the books).',
        'Uploads: resumable-upload completion rate, files stuck in pending, block-server errors, and bytes sent per edit compared with file size, which shows whether delta sync is working.',
        'Consistency: failed cache invalidations, replica lag, and sync conflicts per thousand edits; a spike points to a client bug.',
        'Notification tier: open connections per server, reconnect rate, and how long clients take to reconnect after a server is lost.',
        'Storage: dedup ratio, bytes stored per user against the 10 GB quota, versions per file and data moved to cold storage; alert when storage is projected to run out within days, Acing’s saturation alert (2.5).',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: block servers that split files into 4 MB blocks, compress, encrypt and delta-sync them into replicated cloud storage; a relational, ACID metadata DB with a cache invalidated on write; parallel metadata and content uploads with pending and uploaded states; first-processed-wins conflicts that keep both copies; long-polling notifications with an offline backup queue; block dedup, version limits and cold storage.',
        'Tradeoffs accepted: every file crosses the network twice, users resolve conflicts by hand, reconnect storms when a notification server dies, and capped version history.',
        'Alternative (Xu): upload straight from the client to cloud storage. It is faster because the file is transferred once, but chunking, compression and encryption must then be built for iOS, Android and the web, which is error-prone and costly, and a client can be hacked or manipulated, so client-side encryption is not ideal.',
        'Presence service (Xu): move online/offline logic out of the notification servers into its own service, so other services can use it too.',
        'Next steps: detailed sharing permissions, per-device sync cursors, and real-time collaborative editing if the scope grows.',
      ],
    },
  ],
  summary:
    'Google Drive stores, syncs and versions files for 50 M users (10 M daily) with 10 GB each, 500 PB allocated, ~230 uploads/s (~460 at peak) and ~10 TB of new data a day. Clients send content to block servers, which split files into 4 MB blocks, compress and encrypt them and upload only changed blocks (delta sync) to cloud storage replicated across regions. Metadata (user, device, namespace, file, read-only file_version and block rows) lives in a relational database chosen for ACID, behind a cache invalidated on every write, so all clients see the same files. An upload sends metadata (status pending) and content in parallel; the storage callback marks the file uploaded, and the notification service, over long polling because updates are one-way and infrequent, tells other clients to fetch the changed blocks, while an offline backup queue holds changes for offline clients. Conflicts follow first-processed-wins, and the loser sees both copies. Dedup by block hash, version limits and cold storage save space; notification-server crashes cause slow reconnect storms.',
};

export const practice = {
  prompt:
    'Design a file storage and sync service like Google Drive: 50 M signed-up users (10 M daily active) with 10 GB free each, files up to 10 GB, synced across web and mobile clients, with revision history and change notifications.',
  stages: [
    {
      q: 'Which features and qualities do you agree on before designing?',
      sample:
        'Upload and download files, sync them across devices, show revisions, share files, and notify users when a file is edited, deleted or shared, on web and mobile, for any file type up to 10 GB, encrypted in storage. Collaborative editing of one document is out of scope. Reliability comes first because data loss is unacceptable, then fast sync, low bandwidth use, scalability and high availability.',
      keywords: [
        ['sync', 'synchronization'],
        ['revisions', 'revision', 'versions'],
        ['notify', 'notification'],
        ['encrypted', 'encryption'],
        ['data loss', 'reliability'],
        'bandwidth',
      ],
    },
    {
      q: 'Estimate the allocated storage, the upload QPS and its peak.',
      sample:
        '50 M users × 10 GB is 500 PB of allocated space, although actual use is lower. 10 M daily users × 2 uploads ÷ 86,400 s ≈ 230 uploads per second, about 460 at peak, and downloads match at a 1:1 ratio. At 500 KB per file that is about 10 TB of new data a day.',
      keywords: [
        ['500 pb', 'petabytes'],
        ['230', '240', 'per second'],
        ['peak', '460', '480'],
        ['10 tb', 'terabytes'],
        ['1:1', 'downloads'],
      ],
    },
    {
      q: 'Define the main APIs and the metadata schema.',
      sample:
        'Upload comes in two types: simple for small files and resumable for large ones, where the client gets a resumable URL, uploads while tracking the state and resumes after an interruption; download takes a path, and list_revisions takes a path and a limit. All calls are authenticated and use HTTPS. The relational metadata DB has user, device (with a push ID), namespace (a user’s root directory), file (latest state), file_version (read-only history rows) and block tables (hash and order), so any version is rebuilt by joining its blocks in order.',
      keywords: [
        ['resumable', 'resume'],
        'download',
        ['list_revisions', 'revisions'],
        ['file_version', 'version'],
        ['block', 'blocks'],
        'namespace',
      ],
    },
    {
      q: 'Describe the high-level design and what happens during an upload.',
      sample:
        'Clients send file content to block servers, which split files into 4 MB blocks, compress and encrypt each one and store them in cloud storage such as S3, replicated across regions. API servers manage metadata in a relational metadata DB with a cache, and a notification service tells other clients about changes, with an offline backup queue for clients that are offline. An upload sends two requests in parallel: the metadata is saved with status pending and other clients hear a file is coming, while the content goes through the block servers; cloud storage’s completion callback then flips the status to uploaded, and the notification service tells the other clients.',
      keywords: [
        ['block servers', 'block server'],
        ['4 mb', 'blocks'],
        ['cloud storage', 's3'],
        'pending',
        ['completion callback', 'callback'],
        ['notification service', 'notification'],
      ],
    },
    {
      q: 'How do block servers save bandwidth, and how is metadata kept strongly consistent?',
      sample:
        'Block servers split each file into blocks, compress and encrypt them, and on an edit upload only the changed blocks, which is delta sync; each block is identified by its hash, so the new version reuses the unchanged ones. Metadata must look the same on every client, so it lives in a relational database whose ACID transactions commit a version and its blocks together, and the cache is invalidated on every write so it never disagrees with the database. A NoSQL store would need that logic built into the sync code.',
      keywords: [
        ['delta sync', 'changed blocks', 'modified blocks'],
        ['compress', 'compression'],
        'hash',
        ['acid', 'transactions'],
        ['relational', 'sql'],
        ['invalidated', 'invalidate', 'invalidation'],
      ],
    },
    {
      q: 'How are sync conflicts resolved, why long polling, and what happens when a notification server dies?',
      sample:
        'The first version processed wins and the later writer gets a conflict: the system shows that user both their local copy and the latest server version, and they merge or override. Notifications are one-way and infrequent, so long polling is enough and simpler than WebSocket; a client holds a long poll, hears that something changed, fetches the metadata and reconnects at once. A notification server holds over a million connections, so when it dies all those clients must reconnect elsewhere, which is slow, and reconnects should be spread out with jitter. Storage stays affordable through block deduplication by hash, version limits and cold storage.',
      keywords: [
        ['first version wins', 'first processed', 'wins'],
        ['both copies', 'local copy', 'merge'],
        ['long polling', 'long poll'],
        'websocket',
        ['reconnect', 'reconnects'],
        ['deduplication', 'dedup', 'cold storage'],
      ],
    },
  ],
  summary:
    'I would separate file content from metadata. Block servers split files into 4 MB blocks, compress and encrypt them, and send only changed blocks (delta sync) to cloud storage replicated across regions, with block dedup by hash, version limits and cold storage to save space. Metadata (users, devices, namespaces, files, read-only versions and ordered blocks) lives in a relational database for ACID, sharded by user and fronted by a cache invalidated on write, so every client sees the same state. At 10 M DAU that is ~230 uploads/s, ~460 at peak, and 500 PB allocated. An upload sends metadata (status pending) and content in parallel; the storage callback marks it uploaded, and a long-polling notification service tells other clients to fetch the changed blocks, with an offline backup queue for offline devices. The first processed version wins and the loser sees both copies. The weak spot is a notification server crash, whose million clients reconnect slowly, so reconnects are spread with jitter.',
};
