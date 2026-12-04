/** Design a photo-sharing service like Flickr: image storage, processing and delivery (Acing ch. 12). */
export const guided = {
  id: 'photo-sharing',
  title: 'Design a Photo-Sharing Service (Flickr)',
  category: 'media-files',
  difficulty: 'medium',
  tags: ['thumbnails', 'CDN layout', 'upload saga', 'file storage service', 'cursor pagination'],
  concepts: [
    'media-pipeline',
    'back-of-envelope',
    'object-storage',
    'cdn',
    'cdn-invalidation',
    'signed-urls',
    'saga-pattern',
    'idempotent-consumers',
    'caching-layers',
    'pagination',
    'oauth-oidc-tokens',
  ],
  refs: [
    { src: 'acing', ch: 12 },
    { src: 'acing', ch: 12, sec: '12.6' },
    { src: 'acing', ch: 13, sec: '13.3' },
    { src: 'acing', ch: 5, sec: '5.6' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Viewers browse photos shared by others in a grid of thumbnails 50 px wide and open one at a time at full resolution; sharers upload photos (Acing’s user stories).',
        'Access control: a sharer lets a viewer see either all of the sharer’s photos or none. Acing picks this over per-photo control for simplicity.',
        'Metadata: predefined fields whose values the sharer provides, such as location or tags, plus dynamic metadata that changes, such as the list of viewers with read access.',
        'Interaction: comments (the sharer can switch them off, and users can be notified of new ones), favorites, search over titles and descriptions, and programmatic download through an API; personalization only briefly.',
        'Out of scope: filtering by metadata (a simple SQL query parameter), metadata the device records itself (GPS location, clock time, camera details), and video, whose codecs need specialist knowledge.',
        'This is a media design, not a feed design: the hard parts are storing, processing and delivering large image files cheaply, not ranking a timeline.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Scale: one billion users around the world, both people and programs downloading through the API; expect heavy traffic (Acing 12.2).',
        'Availability: high, around five 9s; no outage may stop users from uploading or downloading photos.',
        'Performance: thumbnails within a 1-second p99. Full-resolution downloads and uploads have no strict latency target.',
        'Consistency: eventual. A new photo or comment may take a few minutes to reach the whole user base, trading consistency and latency for lower cost.',
        'Privacy and deletion: privacy-setting changes must take effect sooner; a deleted photo must be inaccessible to everyone within a few minutes, although erasing it from all storage may take a few hours.',
        'Cost controls: a viewer downloads one high-resolution photo at a time but many thumbnails at once, and uploads go one file at a time.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Uploads (Acing): 1% of 1 B users, 10 M sharers, upload 10 high-resolution 10 MB images a day, so 100 M images/day ≈ 1,160 uploads/s on average.',
        'Storage: 100 M × 10 MB = 1 PB a day and 3.65 EB over 10 years (Acing), before replicas and backups.',
        'Upload bandwidth: 1 PB ÷ 86,400 s ≈ 11.6 GB/s (~93 Gbps) on average. Acing calls this “over 1 GB/second” and plans for 10 GB/s at peak, but the average alone is ~12 GB/s; at a 2× peak (assumption) plan for ~23 GB/s.',
        'Thumbnails: a 100 px thumbnail is about 40 KB (Acing), so even at that size 100 M a day add ~4 TB, under 0.5% of the originals.',
        'Why thumbnails cannot be made on request: a grid of more than 10 thumbnails cut from 10 MB originals means reading and resizing over 100 MB per request, in well under a second, again with every scroll (Acing).',
        'Reads (assumption, not in the books): if 100 M people a day each open 10 pages of 10 thumbnails, the CDN serves 10 B thumbnails a day ≈ 116 K/s, and the backend answers 1 B page requests ≈ 12 K/s for CdnPath lists.',
      ],
    },
    {
      name: 'API',
      points: [
        'GET /v1/images/exists?hash={sha256} → { uploaded }: the client hashes the image first, so a retry after a lost success response does not upload the file twice (Acing’s first upload step).',
        'POST /v1/images (the image, optionally compressed, plus JSON with album, title, description and tags) → 201 { imageKey, status: processing }. The backend answers only once the thumbnail generation event is safely produced; otherwise it returns 504 and the client starts again from the hash check (Acing).',
        'GET /v1/sharers/{sharerId}/thumbnails?previous_last={key}&limit=10 → { items: [{ cdnPath, title }], cdnToken }: one page of the grid after the Share check, with a temporary OAuth2 token for reading from the CDN.',
        'GET https://cdn.example.com/{cdnPath}?secure={token} fetches a thumbnail or the full image straight from the CDN, which verifies the signed URL before serving it (Acing 13.3).',
        'PUT and DELETE /v1/sharers/{sharerId}/viewers/{viewerId} grant and revoke access; POST /v1/images/{key}/favorite and POST /v1/images/{key}/comments; PATCH /v1/images/{key} { commentsEnabled }; GET /v1/search?q= searches titles and descriptions.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Image (Acing’s SQL listing): cdn_path primary key, the file’s path on the CDN; cdn_photo_key, unique, assigned by the CDN; file_key, unique, assigned by the file storage service and unneeded if files are deleted there once on the CDN; resolution enum (thumbnail, hd); owner_id; is_public, default true.',
        'Index: a composite index on resolution and owner, because fetching one user’s thumbnails or HD images is the common query. Acing’s listing names the index columns Resolution and UserId, which do not exist in its own table; the index should be on (resolution, owner_id).',
        'ImageDir (cdn_dir primary key, user_id) records the CDN directory assigned to each sharer. Share (id, cdn_photo_key, user_id) and Favorite (id, cdn_photo_key, user_id) are separate tables, rather than a sparse is_favorite column in Share that would waste storage (Acing).',
        'Two fixes to Acing’s schema: Favorite declares cdn_photo_key and user_id each UNIQUE on its own, which would allow only one favorite per photo and one per user, so the constraint must be UNIQUE (user_id, cdn_photo_key). And since access is all-or-nothing per sharer, a Share table keyed by (sharer_id, viewer_id) fits the requirement better than one row per photo.',
        'Store split: dynamic data that can change or be deleted (comments, profiles, settings, access lists) goes in SQL, with reads scaled by replicas and caching as in Acing ch. 4; immutable image files and their JSON metadata files go to object storage and the CDN.',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Initial architecture (Acing): sharers and viewers go through a backend that talks to an SQL service; image files and image metadata (formatted JSON or YAML) live on a CDN, most likely a third-party one, and viewers download them directly from it.',
        'A file storage service buffers uploads and handles every interaction with the CDN: under its SLA the CDN may take a few hours to replicate a new image to all its data centers, uploading straight to it may be too slow for sharers, and it may not support many sharers uploading at once, while our own service scales with write traffic.',
        'Keep or delete after copying: files can be deleted from the file storage service once they reach the CDN, or kept as a backup in case the CDN misses its SLA, deletes files after a retention period of weeks or months, or must be disconnected because of a security problem.',
        'Asynchronous steps run over Kafka topics between the backend, the file storage service and a thumbnail generation service, so a slow CDN or a burst of uploads never blocks the sharer.',
        'Few writers to the CDN: only the file storage service may write to it, because every service allowed to write there is more security surface to maintain (Acing).',
        'Upload path: Acing sends the bytes through the backend to the file storage service (or, with client-side thumbnails, POSTs a compressed folder straight to the user’s CDN directory). Xu’s YouTube design instead returns a pre-signed URL so the client writes straight to object storage and API servers never carry the bytes, a real saving at ~12 GB/s of uploads; the CDN copy and thumbnail steps must then start from the storage’s upload-completion callback, as in Xu’s Google Drive flow (our comparison, not in Acing).',
      ],
      diagram: `Upload
Sharer ─image─► Backend ─► File storage service ─► Object storage
                            │     │ event ▲ thumbnails   │ copy (async)
                   CDN keys │     │       │              ▼
                            ▼     ▼       │      CDN (images, JSON)
                           SQL   Thumbnail service
Download
Viewer ─list─► Backend ─► SQL (Share, Image) ─► CdnPaths + token
Viewer ─GET cdnPath, signed with the token─► CDN ─► thumbnail grid`,
    },
    {
      name: 'Organizing directories and files on the CDN',
      points: [
        'Hierarchy (Acing 12.5): user, then album, then resolution, then file. Dates could be added as a level, since users care most about recent files.',
        'Each sharer gets a CDN directory, tracked in ImageDir. An album holds zero or more photos and each photo belongs to exactly one album; photos not in an album go into an album called default.',
        'An album directory holds one subdirectory per resolution plus a JSON metadata file for each image: original/swans.png beside thumbnail/swans_thumbnail.png.',
        'CdnPath template: <album_name>/<resolution>/<image_name.extension>, e.g. nature/original/swans.png. The user is not part of the path because the row already records the owner.',
        'Files never change, so browsers and the CDN can cache them for a long time; a changed image gets a new fingerprinted name, Acing’s answer to cache invalidation for static files (4.11, 13.7).',
        'Decision: per-sharer directories with album and resolution levels. Cost: a photo cannot sit in two albums without a copy or another layout, and renaming an album means moving files and rewriting their CdnPath values.',
      ],
      diagram: `CDN root
├── alice/                  ImageDir: one directory per sharer
│   ├── nature/             album (photos outside albums: default/)
│   │   ├── original/swans.png
│   │   ├── thumbnail/swans_thumbnail.png
│   │   └── swans.json      image metadata file
│   └── default/
└── bob/
CdnPath = <album>/<resolution>/<image>: nature/original/swans.png`,
    },
    {
      name: 'Deep dive: when to make thumbnails',
      points: [
        'MVP: send full-resolution images and let the img tag’s width or height attribute shrink them on screen (mobile apps have similar markup). It is simple, but every grid downloads every image at full size, so network cost is high and it does not scale (Acing 12.2).',
        'On request, on the server: generate each thumbnail when a viewer asks. A grid of more than 10 thumbnails from 10 MB originals means over 100 MB processed in well under a second, many times over as the viewer scrolls.',
        'That is feasible only with processing and storage on the same SSD machines, which is prohibitively expensive, rules out splitting processing and storage into separate services, and would still move many GB a second between them within a 1-second p99.',
        'At upload: generate and store the thumbnail right after the file is uploaded and serve the stored copy. Each is a few KB, so storage is cheap, and both thumbnails and originals can be cached on the client.',
        'Decision: generate at upload, the only scalable approach in Acing’s analysis. Cost: every photo pays for thumbnail work and storage even if nobody ever views it, and a new photo appears in grids only once its thumbnail exists.',
      ],
    },
    {
      name: 'Deep dive: thumbnails on the client or the server',
      points: [
        'Client-side (Acing 12.6.1): generate the thumbnail, put both files in a folder compressed with Gzip or Brotli, POST it to the user’s CDN directory with a JSON body giving the number and resolution of images, then create directories, unzip, write and replicate on the CDN side. It saves backend compute, and a ~40 KB, 100 px thumbnail adds little traffic.',
        'Its costs: we do not control the device, so bugs are hard to reproduce. Slow CPUs, low memory or storage, OS bugs, other apps, malware, blocked ports or VPNs and dropped connections all break generation; it must be built separately for browser, Android and iOS; and it needs storage permissions some users refuse. The client should save the thumbnail before uploading, so a retry does not regenerate it.',
        'Slow releases: client code cannot use CI/CD, so each version goes through manual alpha testing and a gradual rollout. Acing’s safe-change pattern runs the new function beside the old one and logs its exceptions, then switches over with the old function as fallback, and deletes the old code only when the new one is mature.',
        'Server-side (Acing 12.6.2): more hardware and another service to build and run, but written with the same languages and tools as every other service and deployed continuously.',
        'Both (Acing 12.6.3): ship server-side generation for every client first, then add client-side generation with the server as fallback. Clients send version codes, so requests from a version with known bugs are sent to server-side generation until users update.',
        'Decision: server-side first, client-side later behind that fallback. Cost: two implementations to maintain and more complexity than server-only, though cheaper than trying to make client-side generation bulletproof on its own.',
      ],
    },
    {
      name: 'Deep dive: the upload saga',
      points: [
        'Choreography saga over Kafka topics (Acing 12.6.2), steps 1–7: the client hashes the image and asks, through the backend, whether the file storage service already has it; if not, it uploads the file through the backend, and the file storage service writes it to object storage and produces an event to the CDN topic.',
        'Steps 8–12: the file storage service consumes that event, asks the CDN by hash whether it already holds the file (a host may have crashed after uploading but before checkpointing), uploads it to the CDN asynchronously and produces a thumbnail generation event. Only then does the backend confirm the upload; if producing the event fails, the user gets a 504 Timeout and starts again.',
        'Steps 13–19: the thumbnail generation service consumes the event, fetches the file from the file storage service, generates thumbnails and writes them back through it, then requests a CDN copy over the CDN topic; the file storage service writes them to the CDN and inserts the returned key into SQL if absent. A host that dies during steps 16–18 is replaced and reruns from step 16, cheap for a few-KB thumbnail, and a periodic job deletes buffered files and old hashes after about an hour.',
        'The thumbnail service never writes to the CDN: as a self-contained service that only reads from and writes to the file storage service, it never has to wait out CDN load while watching its own disk, and each extra CDN writer is security surface.',
        'Transaction types: steps before 11 are compensable, since the user has not been told the upload succeeded; step 11, producing the thumbnail event, is the pivot; the later steps are retriable and bound to succeed because the image is safely stored. The topic also stops a burst of uploads from overloading thumbnail generation.',
        'Orchestration alternative: the backend acts as orchestrator, producing requests to file storage, CDN and thumbnail topics and consuming their response topics, which shows the whole flow in one place at the cost of more topics and a backend coupled to every step. Decision: choreography with idempotent consumers keyed by image hash. Acing relies on Kafka’s exactly-once guarantee for repeated events, but a client that restarts from step 1 produces a new event that only an idempotent consumer absorbs (general practice, not in the books).',
      ],
    },
    {
      name: 'Downloading images and data',
      points: [
        'A viewer asks for a sharer’s thumbnails (Acing 12.7): query the Share table for the sharers who allow this viewer; query the Image table for the CdnPath values of their thumbnail-resolution images; return those with a temporary OAuth2 token; the client downloads the thumbnails from the CDN, which checks the token.',
        'CDN tokens (Acing 13.3): the app generates each token from its secret key, the CDN URL the token is valid for, an expiry and optionally allowed IPs or countries. An expired token gets a 302 back to the app for a fresh one, tokens stop hotlinking, and keys are rotated with an overlap period.',
        'Server caches: a Redis cache holds popular thumbnails and popular full-resolution images, while dynamic data such as comments, profiles and settings stays in SQL because it is updated and deleted.',
        'Client cache: images never change, so when a viewer favorites a photo the client can keep its thumbnail and full image locally if it has room, and the favorites grid then costs no server resources and appears instantly.',
        'Revocation: removing a share or a photo’s rows hides it from the next list request, and a short token expiry limits how long an already-issued URL keeps working, which meets the few-minutes target; purging the files can take the permitted hours (our reasoning from Acing’s requirements).',
      ],
    },
    {
      name: 'Deep dive: paginating a user’s photos',
      points: [
        'Pages of 10 thumbnails (Acing 12.7.1): page 1 holds thumbnails 1–10 and page 2 holds 11–20. If a new thumbnail 0 appears while the viewer is on page 1, an offset query for page 2 returns 10–19, repeating one.',
        'Versioned pages: GET thumbnails?page=<n>&page_version=<v>. The response carries page_version, the client reuses it while flipping through pages, and omitting it returns the latest page 1. This works only if thumbnails are added or deleted at the start of the list.',
        'Cursors: the client passes the item it last saw, GET thumbnails?previous_last=<last_item> to go forward and previous_first=<first_item> to go back, and the server returns the 10 items after or before it.',
        'Why cursors work, Acing’s exercise for the reader: a cursor anchors the page to an item rather than a position, so inserts and deletes elsewhere in the list cannot shift it. The query seeks past the cursor on an index of the sort key instead of skipping rows (general practice, not in the books).',
        'Decision: cursor pagination on a unique, immutable sort key such as (created_at, image key). Cost: no jumping to an arbitrary page number, and a sort order that must never change for existing rows.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Upload ingest, ~12 GB/s on average: the file storage service is a horizontally scaled write buffer. Acing replicates it only within the data center, since the CDN copy can serve recovery after a major outage; the two are backups for each other.',
        'Storage, 1 PB a day: a second full copy outside the CDN doubles the bill, so either delete buffered files once the CDN has them or keep backups on cheaper storage. Acing suggests different storage systems for old and new files, or for popular and other images (12.10).',
        'Thumbnail generation, ~1,160 images/s: stateless workers consume the thumbnail topic and scale on consumer lag, while the topic absorbs bursts.',
        'SQL: about 200 M Image rows a day (a thumbnail row and an HD row per photo) needs sharding, for example by owner_id so a user’s grid reads one shard (general practice, not in the books), plus read replicas and caching (Acing ch. 4).',
        'Search: an Elasticsearch index over titles, descriptions and tags gives fuzzy matching without loading SQL (Acing 12.10).',
        'At 10× (10 PB of uploads a day), CDN capacity and price set the limit rather than our servers, which is why the download path depends on tokens and caches instead of backend bandwidth.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Lost success response: the client retries, the hash check finds the file already uploaded, and it is not uploaded twice (Acing step 1).',
        'Kafka unavailable at the pivot: the backend returns 504 and the client restarts from the hash check; nothing has been promised yet, so the earlier steps are compensable.',
        'File storage host dies after a CDN upload but before its checkpoint: the replacement asks the CDN by hash before uploading again; during the thumbnail copy it reruns from step 16.',
        'Thumbnail generation slow or down: events wait in the Kafka topic, and the photo, already stored, gets its thumbnail when workers catch up. A client-side generation failure falls back to the server.',
        'CDN outage or missing file: the file storage service and the CDN back each other up, so files can be pushed again from the buffer, and a CDN that dropped an asset after its retention period fetches it again from the origin (Acing ch. 13).',
        'SQL primary down: promote a replica; listing pages keep reading from replicas meanwhile.',
      ],
    },
    {
      name: 'Monitoring and alerting',
      points: [
        'Acing 12.8: on top of the usual signals from 2.5 (latency, traffic, errors and saturation), monitor and alert on file uploads, file downloads and requests to the SQL database.',
        'Downloads: thumbnail p99 against the 1-second target, CDN hit and miss rates (Acing 13.8 logs misses with low-urgency alerts), 4xx and 5xx rates, and token rejections, which reveal hotlinking or token bugs.',
        'Uploads: success and failure rates, 504s at the pivot, time from upload to thumbnail on the CDN, and a per-upload state the sharer can see (in progress, completed, failed), as Acing’s CDN chapter recommends.',
        'Pipeline: consumer lag on the CDN and thumbnail topics, retries per step, and files left in the file storage service past the cleanup window.',
        'SQL and storage: query p99 and errors, replica lag, and saturation alerts that fire days before storage runs out, essential at 1 PB a day; plus unusual or malicious activity such as bulk scraping.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a backend with SQL for dynamic data; a file storage service that buffers uploads and alone writes to the CDN; per-sharer CDN directories by album and resolution; thumbnails generated at upload, server-side first and client-side later; a choreography saga over Kafka with the thumbnail event as its pivot; CDN tokens, Redis and client caches, and cursor pagination.',
        'Tradeoffs accepted: a few minutes of eventual consistency, extra storage for buffered copies and thumbnails, an upload flow harder to trace than a single request, and two thumbnail implementations.',
        'Other services (Acing 12.9): premium features such as paid full-resolution downloads with sales metrics, a free tier of 1,000 photos, payments and taxes, content moderation through reports, staff and machine learning, advertising, and personalization through experiments.',
        'Further topics (Acing 12.10): finer-grained access control per image or resolution, groups with admins, copyright licenses with invisible watermarks, data-loss and breach prevention, batch pipelines for popular photos and upload counts, following users, and video streaming.',
      ],
    },
  ],
  summary:
    'Flickr at Acing’s scale means 1 B users, of whom 10 M upload ten 10 MB photos a day: 1 PB a day, ~11.6 GB/s of uploads and 3.65 EB in 10 years, with a 1-second p99 for thumbnails and eventual consistency for everything else. A backend serves dynamic data from SQL (Image, ImageDir, Share, Favorite), and a third-party CDN serves the immutable files, laid out per sharer by album and resolution. A file storage service buffers uploads, because the CDN replicates slowly and cannot absorb many uploaders, and it alone writes to the CDN. Thumbnails cannot be cut on request from 10 MB originals, so they are generated at upload: server-side first, client-side later with server fallback. The upload is a choreography saga over Kafka: hash check, store, async CDN copy, then the thumbnail event as the pivot, after which the user is told it succeeded. Viewers get CdnPaths plus a temporary token, download from the CDN with Redis and client caches behind it, and page with previous_last and previous_first cursors.',
};

export const practice = {
  prompt:
    'Design a photo-sharing service like Flickr for 1 B users worldwide, where 10 M users each upload ten 10 MB photos a day and viewers browse grids of thumbnails within a 1-second p99.',
  stages: [
    {
      q: 'Which user stories and non-functional requirements do you settle first?',
      sample:
        'Viewers browse a grid of small thumbnails and open one photo at a time at full resolution; sharers upload photos, give viewers all-or-nothing access and add metadata such as location and tags; users comment, favorite and search titles and descriptions, and programs can download through an API. Video and device-recorded metadata are out of scope. The service must scale to a billion users with very high availability and a 1-second p99 for thumbnails, while uploads and full-size downloads have no strict latency and new photos may take minutes to appear everywhere.',
      keywords: [
        ['thumbnails', 'thumbnail'],
        ['upload', 'sharer'],
        ['all-or-nothing', 'access control', 'access'],
        ['comment', 'favorite'],
        ['1-second p99', 'p99', 'latency'],
        ['minutes', 'eventual', 'eventually'],
      ],
    },
    {
      q: 'Estimate upload volume, storage and bandwidth, and explain why thumbnails cannot be made on request.',
      sample:
        '10 M sharers × 10 photos × 10 MB is 1 PB a day and 3.65 EB over ten years, and 100 M photos a day is about 1,160 uploads per second. 1 PB ÷ 86,400 s is about 11.6 GB/s on average, so peaks need more than twice that. Building a grid on request from 10 MB originals would mean resizing over 100 MB per request in under a second, so thumbnails of a few KB are generated once at upload and stored.',
      keywords: [
        ['1 pb', 'petabyte'],
        ['3.65 eb', 'exabytes', 'ten years'],
        ['11.6 gb', 'gb/s', 'bandwidth'],
        ['1,160', 'per second'],
        ['100 mb', 'on request'],
        ['at upload', 'generated once', 'precompute'],
      ],
    },
    {
      q: 'Define the main APIs and the SQL schema, and say what lives in SQL and what on the CDN.',
      sample:
        'The client first calls GET /v1/images/exists with the image hash, then POSTs the image and gets a key once the thumbnail event is queued; viewers call GET /v1/sharers/{id}/thumbnails with a previous_last cursor and receive CdnPath values plus a temporary token for the CDN. The Image table is keyed by cdn_path with the CDN’s photo key, our file key, the resolution, the owner and is_public, indexed on resolution and owner; ImageDir maps each sharer to a CDN directory, and Share and Favorite record access and favorites, with one unique key on user and photo together. Comments, profiles and settings change, so they live in SQL, while immutable image files and JSON metadata live on the CDN.',
      keywords: ['hash', ['cdn_path', 'cdnpath', 'cdn path'], 'resolution', ['imagedir', 'directory'], ['favorite', 'share'], 'token'],
    },
    {
      q: 'Walk through the high-level architecture and how the files are organized on the CDN.',
      sample:
        'Users go through a backend backed by SQL, and images plus their JSON metadata are served from a third-party CDN. A file storage service sits in between as an upload buffer, because the CDN can take hours to replicate and may not handle many simultaneous uploads, and it is the only service allowed to write to the CDN; it can also keep files as a backup. Each sharer has a CDN directory organized by album, then resolution, then file, so a CdnPath looks like nature/original/swans.png, with the thumbnail under nature/thumbnail.',
      keywords: [['backend', 'sql'], ['file storage service', 'buffer'], 'cdn', 'album', 'resolution', ['backup', 'only service']],
    },
    {
      q: 'Should thumbnails be generated on the client or the server, and how does the upload saga guarantee they get made?',
      sample:
        'Client-side generation saves backend CPU, but we cannot control devices, failures are hard to reproduce, it must be built for every platform and releases are slow without CI/CD, so I would start server-side and later add client-side generation with the server as a fallback, routing buggy client versions to the server. On the server the upload is a choreography saga over Kafka: the file storage service stores the image, copies it to the CDN asynchronously and produces a thumbnail generation event, and only then does the backend confirm the upload. That event is the pivot: earlier steps are compensable and later ones are retried until they succeed, with the thumbnail service writing through the file storage service rather than to the CDN.',
      keywords: [
        ['client-side', 'client side'],
        ['server-side', 'server side'],
        ['fallback', 'fall back'],
        ['saga', 'choreography'],
        ['kafka', 'event'],
        ['pivot', 'compensable', 'retriable'],
      ],
    },
    {
      q: 'How do you paginate a user’s photos, and what happens when an upload step or the CDN fails?',
      sample:
        'Offset pages shift when a new thumbnail arrives, so page 2 would repeat an item, and versioned pages only work for changes at the start of the list, so I would use cursors: previous_last to go forward and previous_first to go back. If the success response is lost, the client retries and the hash check skips a second upload; if producing the thumbnail event fails, the backend returns 504 and the client restarts. A file storage host that dies after uploading to the CDN checks by hash before uploading again, the Kafka topic buffers thumbnail work when generators fall behind, and the file storage service and the CDN serve as backups for each other.',
      keywords: [
        ['cursor', 'cursors', 'previous_last'],
        ['offset', 'page_version', 'versioned'],
        ['hash check', 'hash'],
        ['504', 'timeout'],
        ['kafka', 'buffers'],
        ['backups', 'backup'],
      ],
    },
  ],
  summary:
    'I would split dynamic data from immutable files. A backend serves SQL tables (Image keyed by cdn_path with resolution and owner, ImageDir, Share, Favorite), while a CDN serves image files and JSON metadata from per-sharer directories organized by album and resolution. At 10 M uploaders × 10 photos × 10 MB that is 1 PB a day, ~11.6 GB/s, so a file storage service buffers uploads and is the only writer to the CDN, which replicates slowly. Thumbnails are generated at upload, since cutting them on request from 10 MB originals cannot meet a 1-second p99: server-side first, client-side later with server fallback. The upload is a choreography saga over Kafka with a hash check for retries, an asynchronous CDN copy, and the thumbnail event as the pivot before success is returned, with idempotent consumers. Viewers get CdnPaths and a temporary token, download from the CDN behind Redis and client caches, and page with cursors.',
};
