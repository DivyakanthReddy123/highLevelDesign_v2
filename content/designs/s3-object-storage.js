/** Design S3-like object storage: buckets, objects, durability and metadata at 100 PB (Xu Vol. 2 ch. 9). */
export const guided = {
  id: 's3-object-storage',
  title: 'Design S3-like Object Storage',
  category: 'media-files',
  difficulty: 'hard',
  tags: ['object storage', 'replication', 'erasure coding', 'metadata sharding', 'multipart upload'],
  concepts: [
    'object-storage',
    'back-of-envelope',
    'availability-nines',
    'replication',
    'consensus',
    'consistent-hashing',
    'storage-engines',
    'sharding',
    'normalization-denormalization',
    'pagination',
    'slo-sla-error-budget',
  ],
  refs: [
    { src: 'xu2', ch: 9 },
    { src: 'acing', ch: 4, sec: '4.1' },
    { src: 'ddia', ch: 5, sec: 'Synchronous Versus Asynchronous Replication' },
    { src: 'ddia', ch: 3, sec: 'Comparing B-Trees and LSM-Trees' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Features (Xu’s scope): create buckets, upload and download objects, version objects, and list the objects in a bucket the way aws s3 ls does.',
        'A bucket is a logical container for objects with a globally unique name, and it must exist before anything is uploaded. An object is a payload of arbitrary bytes plus metadata, a set of name-value pairs.',
        'Versioning keeps several variants of an object in one bucket so accidental deletes and overwrites can be undone; it is switched on per bucket. Every bucket and object is addressed by its own URI through a RESTful API.',
        'Sizes: anything from tens of KB to several GB. Small objects arrive in great numbers, and both ends of the range need efficient storage.',
        'Volume: 100 PB of data in one year.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Durability: six nines (99.9999%) of stored data must survive.',
        'Availability: four nines (99.99%), about 53 minutes of downtime a year.',
        'Storage efficiency: keep cost down while staying reliable and fast; at petabyte scale disk is the main bill.',
        'For comparison, Xu quotes the SLA of S3 Standard-Infrequent Access: designed for 99.999999999% durability across availability zones, resilient to losing a whole zone, and designed for 99.9% availability. Durability and availability are separate promises.',
      ],
    },
    {
      name: 'Storage 101: block, file and object',
      points: [
        'Block storage (since the 1960s): HDDs and SSDs, attached to the server or reached over Fibre Channel or iSCSI. The server sees a volume of raw blocks that it can format as a file system or hand to an application; databases and virtual machine engines drive the blocks directly for the last bit of performance. Cost is high and scalability medium.',
        'File storage sits on top of block storage and exposes files in nested directories. Many servers can mount it over SMB/CIFS or NFS without managing blocks or volumes, which makes it the usual way to share files inside an organization.',
        'Object storage, the newest of the three, accepts lower performance in exchange for high durability, huge scale and low cost. Objects live in a flat namespace with no directories and are reached through a RESTful API; the typical contents are rarely touched data such as archives and backups. Examples: AWS S3, Google’s object storage, Azure Blob Storage.',
        'Mutability splits them: block and file content can be edited in place, while an object can only be replaced, possibly as a new version. All three can be strongly consistent (S3 is, per Xu’s table).',
        'When each fits: block storage for virtual machines and databases, file storage for general file access, object storage for binary and unstructured data at scale. Acing adds that web applications rarely touch block storage directly.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Object mix (Xu): 20% small (under 1 MB), 60% medium (1–64 MB) and 20% large (over 64 MB), with typical sizes of 0.5 MB, 32 MB and 200 MB.',
        'Average object: 0.2 × 0.5 + 0.6 × 32 + 0.2 × 200 = 0.1 + 19.2 + 40 = 59.3 MB.',
        'Object count: 100 PB = 10^11 MB; at Xu’s 40% storage usage ratio, 0.4 × 10^11 MB ÷ 59.3 MB ≈ 0.67 B objects. Xu prints 0.68 B; the difference is rounding.',
        'Metadata: at ~1 KB per object, 0.67 B objects need ~0.67 TB, and another 100 PB arrives every year, so the metadata keeps growing.',
        'IOPS: a 7,200 rpm SATA disk manages only 100–150 random seeks per second (Xu). With 10 TB disks (assumption), 100 PB is ~10,000 disks and ~1–1.5 M random IOPS for the whole fleet, so small-object reads are bounded by seeks, not bytes (our arithmetic).',
        'Redundancy multiplies disk: every PB of objects costs 3 PB with three copies (200% overhead) or 1.5 PB with erasure coding (50% overhead).',
      ],
    },
    {
      name: 'API',
      points: [
        'Create a bucket: PUT /{bucket}, for example PUT /bucket-to-share.',
        'Upload: PUT /{bucket}/{object} with Content-Type, Content-Length and user metadata headers such as x-amz-meta-author, the payload in the body. Download: GET /{bucket}/{object} returns the bytes; a GET whose current version is a delete marker returns 404.',
        'List: all buckets of a user (aws s3 list-buckets); the objects one level under a prefix (aws s3 ls s3://mybucket/abc/); or everything under it (--recursive). Results come in pages, each with a cursor for the next page.',
        'Multipart upload: initiate → uploadID; upload each part with the uploadID and its part number → an ETag; complete with the uploadID, part numbers and ETags.',
        'Internal data store API: upload(payload) → object_id, a UUID; download(object_id) → bytes. The data store never sees names.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'bucket(bucket_name, bucket_id, owner_id, enable_versioning): small and read-mostly.',
        'object(bucket_name, object_name, object_version, object_id): maps a name, and with versioning a version, to the UUID of the bytes. It supports three queries: find the object_id by name, insert or delete by name, and list a bucket’s objects that share a prefix.',
        'object_mapping(object_id, file_name, start_offset, object_size) on each data node, locating an object inside the large file that holds it.',
        'A listing table, denormalized from the object table and sharded by bucket ID, serves only listing (deep dive).',
        'Stores: bucket and object tables in relational databases (the object table sharded); object_mapping in SQLite on every data node; object bytes appended to large files on the data nodes’ local file systems.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Properties that shape it: objects are immutable (delete or replace, never edit); access is key-value (the URI is the key, the bytes the value); data is written once and read many times (LinkedIn found 95% of requests are reads); and both tiny and huge objects must work.',
        'UNIX analogy: a file system keeps a file’s metadata in an inode whose block pointers lead to the disk blocks holding the data. Here the metadata store plays the inode and the data store the disk, and an object ID sent over the network replaces the block pointer. Xu places the file name in the inode; strictly, UNIX keeps names in directory entries that point to inodes (outside the books), but the analogy holds.',
        'Splitting them pays off: object bytes never change while metadata does, so each side gets its own component, storage and tuning.',
        'Components: a load balancer; a stateless API service that orchestrates every call; IAM for authentication, authorization and access control; the metadata store; and the data store, which stores and fetches bytes by object ID only.',
        'Both stores are logical roles: Ceph’s RADOS Gateway has no standalone metadata store and keeps everything, buckets included, as RADOS objects.',
      ],
      diagram: `              Client
                │ REST over HTTP
                ▼
          Load balancer
                │
                ▼
      API service (stateless) ──authenticate, authorize──► IAM
          │ name → object_id             │ object_id → bytes
          ▼                              ▼
  Metadata service               Data store
  ┌──────────────────┐          ┌──────────────────────────────┐
  │ bucket table     │          │ data routing → placement     │
  │ object table     │          │ primary node → 2 secondaries │
  └──────────────────┘          └──────────────────────────────┘`,
    },
    {
      name: 'Upload and download flows',
      points: [
        'Create a bucket: PUT /bucket-to-share reaches the API service, which asks IAM whether the user has WRITE permission, then has the metadata store add the bucket row and returns success.',
        'Upload: PUT /bucket-to-share/script.txt → WRITE check on the bucket → the API service sends the payload to the data store, which persists it and returns the object’s UUID → the metadata store records object_name, object_id and bucket_id.',
        'Order matters: bytes are written before metadata, so a crash in between leaves unreferenced bytes (orphans for garbage collection), never a name that points at nothing (our inference).',
        'Download: GET /bucket-to-share/script.txt → READ check → the metadata store maps the name to the UUID → the data store returns the bytes for that UUID → the API service sends them back.',
        'Folders are simulated: a bucket has no hierarchy, but names such as bucket-to-share/script.txt or abc/d/e/f/file.txt imitate one.',
      ],
      diagram: `Upload: PUT /bucket-to-share/script.txt
  Client ─► LB ─► API service ─(1) WRITE allowed?─► IAM
                    │ (2) payload ─► Data store ─► object_id (UUID)
                    │ (3) bucket, name, object_id ─► Metadata store
                    └─► 200 OK to the client
Download: GET /bucket-to-share/script.txt
  Client ─► LB ─► API service ─(1) READ allowed?─► IAM
                    │ (2) name ─► Metadata store ─► object_id
                    │ (3) object_id ─► Data store ─► bytes
                    └─► bytes to the client`,
    },
    {
      name: 'Deep dive: the data store',
      points: [
        'Three parts: a data routing service (stateless, behind RESTful or gRPC APIs) that asks the placement service where to write and reads and writes data nodes; the placement service; and the data nodes that hold the bytes.',
        'Placement service: keeps a virtual cluster map of the physical topology (data center → host → partition) and chooses primary and replica nodes so the copies are physically separated, the key to durability. Given a UUID it returns the object’s replication group; the lookup must be deterministic and survive groups being added or removed, which consistent hashing provides.',
        'Heartbeats: each data node’s daemon reports how many drives it manages and how full each is. On first contact the placement service assigns the node an ID, adds it to the map, and returns the ID, the map and where to replicate; a node silent for a configurable 15 s grace period is marked down. The service is critical, so run 5 or 7 nodes with Paxos or Raft: it works while a majority is healthy, so 7 nodes tolerate 3 failures.',
        'Write path: the routing service generates the UUID, asks placement for the primary, and sends it the data and UUID; the primary saves the data and replicates it to two secondaries, answers once they have it, and the UUID returns to the API service.',
        'When to acknowledge: after all three copies (best consistency, highest latency), after the primary and one secondary (medium), or after the primary alone (worst consistency, lowest latency). The last two are forms of eventual consistency, the synchronous-versus-asynchronous choice DDIA describes for replication.',
        'Decision: a consensus-backed placement service with a cluster map and consistent hashing, and three-way replication acknowledged after all three copies. Cost: every write waits for the slowest of three nodes, and the placement cluster is one more consensus system to operate.',
      ],
      diagram: `API service ─(1) bytes─► Data routing ─(2) which nodes?─► Placement
                              │                            service
                              │ (3) bytes + UUID           (cluster map,
                              ▼                            Raft, 5–7 nodes)
                     Primary data node ◄─── heartbeats ───────┘
            (4) replicate │                 │ (4) replicate
                          ▼                 ▼
                Secondary node 1     Secondary node 2
     (5) acknowledged after all three copies → UUID to the API service`,
    },
    {
      name: 'Deep dive: packing small objects into large files',
      points: [
        'Storing each object as its own file breaks down at millions of small objects. A file occupies whole blocks (typically ~4 KB), so a tiny object leaves most of its block empty; the inode table is sized once, at format time, and millions of files can exhaust it; and an operating system copes badly with that many inodes even when it caches file-system metadata.',
        'Fix, in the spirit of a write-ahead log: objects are appended one after another to an open read-write file. Once that file grows to a few GB it is sealed as read-only, serving reads from then on, and a fresh read-write file takes the next writes.',
        'Appends to one file must be serialized, which throttles a many-core server, so give each core that handles writes its own read-write file.',
        'Lookup by UUID needs the file, the start offset and the size, hence object_mapping(object_id, file_name, start_offset, object_size). A save appends the object to the read-write file, inserts its mapping row and returns the UUID.',
        'Where the mapping lives: RocksDB (SSTable-based, fast writes, slower reads) or a relational database (B+ tree, fast reads, slower writes). Objects are written once and read many times, so relational wins, and since the mapping concerns only its own node, each data node gets a SQLite file instead of one giant shared cluster.',
        'Decision: per-core read-write files sealed read-only at a few GB, with a SQLite object_mapping on every data node. Cost: deletes leave holes that only compaction reclaims, and the mapping database sits on every read and write of the node.',
      ],
    },
    {
      name: 'Deep dive: durability and correctness',
      points: [
        'Disks fail, so data is replicated three times. At a 0.81% annual failure rate per drive, three copies give roughly 1 − 0.0081^3 ≈ 0.9999995, about six nines; Xu calls it a very rough estimate, since it treats failures as independent.',
        'Failure domains: parts of one server share a motherboard, power supply and drives (node level); servers in a rack share switches and power (rack level); data centers split share-nothing infrastructure into availability zones. Replicas in different AZs do not change the per-disk math, but they survive power outages, cooling failures and natural disasters.',
        'Erasure coding: split the data into k chunks, compute m parities, and spread all k + m pieces across failure domains; any k of them rebuild the data. 4 + 2 survives the loss of any 2 pieces, and 8 + 4 survives 4.',
        'Replication vs erasure coding (Xu’s Table 9.5): 200% vs 50% storage overhead; ~6 vs ~11 nines of durability (8 + 4, per Backblaze’s calculation); replication needs no computation, writes without parity math and reads one replica even during failures, while erasure coding computes parities on write, reads from at least 8 nodes, and must reconstruct missing pieces before a degraded read completes.',
        'Correctness: in-memory corruption is routine at scale, so verify checksums (MD5 in Xu’s design) across process boundaries. Append a checksum after each object and one for the whole file before it turns read-only; on read, recompute and compare, and on a mismatch read that piece from another failure domain (with 8 + 4, repeat until 8 good pieces are in hand, then reconstruct).',
        'Decision: three-way replication across AZs, as Xu focuses on, with erasure coding where storage cost outweighs latency, and checksums everywhere. Cost: replication pays 200% overhead; erasure coding would cut that to 50% but complicate the data node and slow writes and degraded reads.',
      ],
    },
    {
      name: 'Deep dive: metadata sharding and listing',
      points: [
        'bucket table: 1 M customers × 10 buckets × 1 KB = 10 GB, which fits on one database server; add read replicas if its CPU or network runs short.',
        'object table: too large for one instance, so shard it. By bucket_id: hot shards, because one bucket can hold billions of objects. By object_id: even load, but finding or writing an object by its URI no longer knows which shard to ask. Xu’s choice: hash(bucket_name, object_name), because most operations address an object by URI.',
        'Listing semantics: in s3://mybucket/abc/d/e/f/file.txt the bucket is mybucket and the object name is abc/d/e/f/file.txt; a prefix such as abc/d/e/f/ only imitates a directory. ls on a prefix rolls deeper names up into common prefixes (CA/, NY/ and federal.txt in Xu’s example), while --recursive lists every object under it. On one database this is a prefix query on bucket and name, with the rollup done in application code.',
        'Sharded, that query must run on every shard and the results be merged, and pagination gets hard: shards return different numbers of rows, so the cursor must carry an offset for every shard, hundreds of them.',
        'Decision: denormalize listing data into a separate table sharded by bucket ID and used only for listing, so one bucket’s listing is a single-database query with an ordinary cursor. Cost: the big-bucket hotspot returns on this path, and each write updates two tables (our inference); acceptable because every commercial object store treats listing as a slower path.',
      ],
    },
    {
      name: 'Deep dive: versioning, multipart upload and garbage collection',
      points: [
        'Versioning (per bucket): an upload inserts a new object row with the same bucket and name, a new object_id and an object_version TIMEUUID instead of overwriting. The current version is the row with the largest TIMEUUID, so the metadata store must find it quickly.',
        'Deleting a versioned object inserts a delete marker as the new current version; all earlier versions stay, and a GET that finds a delete marker as the current version returns 404 Object Not Found.',
        'Multipart upload: a multi-GB object sent in one piece restarts from zero if the connection drops. Instead, initiate to get an uploadID, upload parts (a 1.6 GB file as 8 parts of 200 MB), each acknowledged with an ETag, the part’s MD5, then complete with the part numbers and ETags; the store reassembles by part number, which can take minutes.',
        'Garbage: lazily deleted objects (marked, not removed), orphans (half-uploaded data, abandoned multipart uploads, parts left after reassembly) and data that failed checksum verification. It is removed from every copy: primary and backups, or all 12 nodes under 8 + 4 erasure coding.',
        'Compaction: copy the live objects of a read-only file into a new file, skipping deleted ones, then update file_name and start_offset in object_mapping inside one database transaction. Wait until many read-only files qualify and merge them into a few large files, so compaction does not recreate the small-file problem.',
        'Decision: TIMEUUID versions with delete markers, multipart uploads for large objects, and lazy deletion with batched compaction. Cost: versioned buckets keep every version’s bytes until they are deleted for good, and compaction rewrites data in the background, competing with user traffic for disk I/O (our inference).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Data node down: after 15 s without a heartbeat the placement service marks it down, and reads go to the other replicas. Its objects must then be copied elsewhere to restore three copies (our inference; the chapter stops at marking the node down).',
        'Placement service: with 5 or 7 nodes under Raft or Paxos it keeps working while a majority is alive; losing the majority stops new placements, so new writes stall (our inference).',
        'Silent corruption: a checksum mismatch makes the reader fetch another replica, or reconstruct from erasure-coded pieces, and the bad copy becomes garbage to replace.',
        'Weak acknowledgements: if writes were acknowledged by the primary alone, a primary that dies before replicating loses acknowledged data, which is why durability argues for waiting on all three copies.',
        'Interrupted uploads: a multipart upload resends only the parts without an ETag; abandoned uploads become orphans for the garbage collector.',
        'Metadata shard down: the bytes are safe, but objects on that shard cannot be found by name until it recovers, so each metadata shard needs replicas of its own (general practice).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Durability: objects below their target copy count, the re-replication backlog and the time to repair (metrics chosen for this design; the chapter defines none).',
        'Hardware: missed heartbeats and disk failures per day against the 0.81% annual rate, and disk usage against the 40% plan.',
        'Correctness: checksum mismatches per TB read; a rise points to failing hardware or a software bug.',
        'Latency and availability: PUT and GET p99 by object size class, errors against the 99.99% target (about 53 minutes a year), and listing latency for large buckets.',
        'Housekeeping: bytes awaiting garbage collection, compaction throughput, abandoned multipart uploads, and hot metadata shards.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: metadata split from data; a stateless API service with IAM; a placement service with a consensus-backed cluster map; three-way replication across AZs, acknowledged after all copies; small objects packed into large files with a SQLite map per node; an object table sharded by hash(bucket_name, object_name) plus a listing table sharded by bucket; TIMEUUID versions with delete markers; multipart uploads; garbage collection with compaction.',
        'Tradeoffs accepted: 200% storage overhead for simple, fast reads; write latency bound by the slowest replica; slower listing for huge buckets; background compaction I/O.',
        'Next steps: erasure coding for colder data, and features S3 itself added later, such as lifecycle policies, object expiration, event notifications and cross-region replication.',
      ],
    },
  ],
  summary:
    'S3-like object storage keeps 100 PB a year at six nines of durability and four nines of availability. Objects are immutable, addressed by URI, and written once but read many times (95% of requests are reads), so metadata is split from data like a UNIX inode from its disk blocks. A stateless API service checks IAM, then calls a metadata store (bucket table; object table sharded by hash of bucket and object name) and a data store addressed only by UUID. In the data store, a placement service (5 or 7 nodes under Raft or Paxos, a heartbeat-fed cluster map, consistent hashing) picks a primary that replicates to two secondaries in other availability zones before acknowledging. Small objects are appended to read-write files sealed read-only at a few GB, with a SQLite map from UUID to file, offset and size on each node. Three copies give ~6 nines at 200% overhead; 8 + 4 erasure coding gives ~11 nines at 50% but slows reads. Checksums catch corruption. With a 59.3 MB average object, 100 PB at 40% usage holds ~0.67 B objects and ~0.67 TB of metadata. Listing uses a table sharded by bucket, versioning adds TIMEUUID rows and delete markers, multipart uploads carry large objects, and compaction reclaims deleted space.',
};

export const practice = {
  prompt:
    'Design an S3-like object storage service that stores 100 PB a year, holds objects from tens of KB to several GB, and offers six nines of durability and four nines of availability.',
  stages: [
    {
      q: 'Which features and requirements do you confirm before designing an S3-like store?',
      sample:
        'Buckets can be created, objects uploaded and downloaded, versioning enabled per bucket, and a bucket’s objects listed by prefix like aws s3 ls. Objects range from tens of KB to several GB, and we store 100 PB a year. Durability must be six nines and availability four nines, while storage costs stay low.',
      keywords: [
        'bucket',
        ['upload', 'download'],
        ['versioning', 'version'],
        ['list', 'listing', 'prefix'],
        ['100 pb', 'petabyte'],
        ['six nines', 'durability'],
      ],
    },
    {
      q: 'Estimate the number of objects and the size of the metadata.',
      sample:
        'With 20% small objects at about 0.5 MB, 60% medium at 32 MB and 20% large at 200 MB, the average object is 0.1 + 19.2 + 40 = 59.3 MB. 100 PB is 10^11 MB, and at a 40% usage ratio that holds 0.4 × 10^11 ÷ 59.3 ≈ 0.67 billion objects. At about 1 KB of metadata each, that is roughly 0.67 TB of metadata a year.',
      keywords: [
        ['59.3', 'average'],
        ['10^11', '100 pb'],
        ['40%', 'usage ratio'],
        ['0.67 billion', '0.68 billion', 'billion objects'],
        ['1 kb', 'kilobyte'],
        ['0.67 tb', 'metadata'],
      ],
    },
    {
      q: 'Define the main APIs and the metadata tables.',
      sample:
        'PUT /bucket creates a bucket, PUT /bucket/object uploads an object with its metadata headers and GET /bucket/object downloads it; listing takes a bucket and a prefix and returns a page plus a cursor. The bucket table holds bucket_name, bucket_id, owner_id and enable_versioning, and the object table maps bucket_name and object_name, plus object_version, to object_id, the UUID the data store uses. Each data node keeps an object_mapping table from object_id to file name, offset and size.',
      keywords: [
        ['put', 'get'],
        ['prefix', 'cursor'],
        ['bucket table', 'owner_id'],
        ['object_id', 'uuid'],
        ['object_version', 'version'],
        ['object_mapping', 'offset'],
      ],
    },
    {
      q: 'Walk through uploading an object and downloading it again.',
      sample:
        'The client sends PUT /bucket-to-share/script.txt through the load balancer to the stateless API service, which asks IAM whether the user has WRITE permission on the bucket. The API service streams the payload to the data store, which persists it and returns a UUID, and then writes the metadata row linking bucket, name and UUID. A download checks READ permission, maps the name to the UUID in the metadata store, and fetches the bytes from the data store by UUID.',
      keywords: [
        ['load balancer', 'api service'],
        ['iam', 'permission'],
        'data store',
        ['uuid', 'object id'],
        'metadata',
        ['read', 'write'],
      ],
    },
    {
      q: 'How does the data store place, replicate and pack objects?',
      sample:
        'The data routing service asks the placement service for the object’s replication group, found by consistent hashing; the placement service keeps a virtual cluster map fed by heartbeats and runs on 5 or 7 nodes with Raft or Paxos. The primary data node stores the object and replicates it to two secondaries, and acknowledging only after all three gives the best consistency at the highest latency. Small objects are appended to a read-write file that becomes read-only after a few GB, and a per-node SQLite object_mapping table records each UUID’s file, offset and size.',
      keywords: [
        ['placement service', 'placement'],
        ['heartbeat', 'cluster map'],
        ['raft', 'paxos', 'consensus'],
        ['primary', 'secondaries', 'replicate'],
        ['read-write file', 'read-only'],
        ['sqlite', 'object_mapping', 'offset'],
      ],
    },
    {
      q: 'How do you reach six nines of durability, and when would you choose erasure coding over replication?',
      sample:
        'Three replicas of disks with a 0.81% annual failure rate give roughly six nines, and placing them in different availability zones survives power, cooling and disaster events. Erasure coding such as 8 + 4 splits data into 8 chunks plus 4 parities across 12 failure domains, survives any 4 losses and reaches about 11 nines with only 50% overhead instead of 200%, but it costs parity computation, reads from at least 8 nodes and slower degraded reads. Checksums on every object and file catch silent corruption, so a bad copy is read from another failure domain instead.',
      keywords: [
        ['0.81%', 'annual failure'],
        ['availability zone', 'failure domain'],
        ['erasure coding', '8 + 4'],
        ['50%', '200%', 'overhead'],
        ['11 nines', 'nines'],
        ['checksum', 'corruption'],
      ],
    },
  ],
  summary:
    'I would split metadata from data, like a UNIX inode from its disk blocks. A stateless API service behind a load balancer checks IAM, then calls a metadata store (a bucket table, and an object table sharded by hash of bucket and object name) and a data store addressed only by UUID. In the data store, a routing service asks a placement service, a 5–7 node Raft cluster with a heartbeat-fed cluster map, for the replication group; the primary writes and replicates to two secondaries in other availability zones and acknowledges after all three. Small objects are appended to read-write files sealed read-only at a few GB, with a per-node SQLite map from UUID to file, offset and size. Three copies give about six nines; 8 + 4 erasure coding would give ~11 nines at 50% overhead instead of 200%, at the cost of slower reads. Checksums catch corruption. With ~0.67 B objects and ~0.67 TB of metadata a year, listing uses a separate table sharded by bucket, versioning adds TIMEUUID rows and delete markers, multipart uploads carry large objects, and compaction reclaims space.',
};
