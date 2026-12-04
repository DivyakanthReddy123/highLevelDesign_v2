/** Design YouTube: video upload, transcoding and streaming (Xu Vol. 1 ch. 14, Acing ch. 13). */
export const guided = {
  id: 'youtube',
  title: 'Design YouTube',
  category: 'media-files',
  difficulty: 'hard',
  tags: ['transcoding DAG', 'CDN cost', 'pre-signed URLs', 'adaptive streaming', 'GOP chunks'],
  concepts: [
    'media-pipeline',
    'back-of-envelope',
    'object-storage',
    'cdn',
    'signed-urls',
    'message-queues',
    'encryption-privacy',
    'retries-backoff',
    'failover-split-brain',
    'stateless-services',
  ],
  refs: [
    { src: 'xu1', ch: 14 },
    { src: 'acing', ch: 13, sec: '13.1' },
    { src: 'acing', ch: 13, sec: '13.3' },
    { src: 'ddia', ch: 5, sec: 'Handling Node Outages' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Core features: upload a video and watch a video (Xu). Comments, likes, sharing, playlists, subscriptions and recommendations are out of scope; live streaming is a follow-up.',
        'Clients: mobile apps, web browsers and smart TVs, so every video must play on very different devices, screens and connections.',
        'Users: 5 M daily active users who spend 30 minutes a day on average, a large share of them outside the home country.',
        'Input: the system accepts most resolutions and formats, focuses on small and medium videos with a 1 GB maximum, and must encrypt videos.',
        'Build on the cloud: use existing blob storage and a CDN rather than building them. Both are extremely complex and costly to build, and even Netflix runs on Amazon’s cloud while Facebook uses Akamai’s CDN (Xu).',
        'Goals from Xu: fast uploads, smooth streaming, switchable video quality, low infrastructure cost, and high availability, scalability and reliability.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Fast, resumable uploads: a 300 MB upload over a mobile network must survive interruptions without starting again from zero.',
        'Smooth playback: video starts almost at once and adapts its quality to the viewer’s bandwidth instead of stalling; viewers can also switch quality by hand.',
        'Low latency worldwide: viewers stream from the nearest CDN edge and uploaders send to a nearby upload center.',
        'Durability and availability: an accepted original must never be lost, and metadata is sharded and replicated so that no single server takes the service down.',
        'Cost is a requirement, not an afterthought: CDN egress dominates the bill, so the design must decide which bytes are worth serving from the CDN.',
        'Processing may be asynchronous: a video can take minutes to become playable, provided the uploader is told when it is ready or why it failed.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Uploads: 5 M DAU × 10% uploading 1 video a day = 500 K videos/day ≈ 6 uploads/s on average.',
        'Storage: 500 K × 300 MB = 150 TB of new originals a day (Xu), about 55 PB a year before replicas and transcoded copies.',
        'Ingest bandwidth: 150 TB ÷ 86,400 s ≈ 1.7 GB/s ≈ 14 Gbps on average, spread across upload centers.',
        'Views: 5 M × 5 videos = 25 M views/day ≈ 290 views/s. At 0.3 GB per view that is 7.5 PB/day ≈ 87 GB/s ≈ 0.7 Tbps of egress on average.',
        'CDN cost: at Amazon CloudFront’s ~$0.02 per GB (Xu’s figure, all traffic from the US), 25 M × 0.3 GB × $0.02 = $150,000 a day, about $55 M a year, the largest line in the budget.',
        'Sanity check: 30 minutes over 5 videos is 6 minutes per video, so 300 MB per video is ~0.8 MB/s ≈ 7 Mbps, a plausible HD bitrate. The cost estimate assumes every view plays the whole file at that rate, so partial views and lower-resolution renditions make the real bill smaller.',
      ],
    },
    {
      name: 'API',
      points: [
        'POST /v1/videos { fileName, sizeBytes, format } → 201 { videoId, uploadUrl }. The API server checks the user and the 1 GB limit, creates the video row with status uploading and returns a pre-signed URL for the object in original storage.',
        'PUT {uploadUrl}?part={n} uploads one GOP-aligned chunk; a failed part is retried alone, and the upload completes when every part has arrived. Signing a URL per part is general practice (S3 multipart uploads), not in the books.',
        'PUT /v1/videos/{videoId} { title, description, visibility } → 200 runs in parallel with the byte upload, Xu’s flow b; API servers write the metadata to the cache and the database.',
        'GET /v1/videos/{videoId} → { title, status: uploading | processing | ready | failed, errorCode?, durationS, thumbnailUrl, playbackUrl }, where playbackUrl is a signed CDN URL for the stream; a failed video carries a proper error code such as malformed_video (Xu).',
        'When the completion handler marks a video ready, API servers inform the uploader that it can be streamed (Xu’s last upload step), for example through a push notification or the uploader’s next status poll.',
        'Admin: DELETE /v1/videos/{videoId} takes a video down, marking it removed in metadata and purging its renditions from the CDN.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'video, keyed by video_id: owner_id, title, description, status, original_object_key, size_bytes, format, duration, created_at. Xu’s metadata covers the video URL, size, resolution, format and user info.',
        'rendition, keyed by (video_id, resolution, bitrate): codec, container and the object key or CDN path of one encoded output, such as funny_720p.mp4.',
        'Stores (Xu): metadata in a database that is sharded and replicated, behind a metadata cache that holds video and user objects; originals and transcoded files in blob storage; the most popular renditions on the CDN.',
        'Shard by video_id, because watch pages read one video at a time. A creator’s list of uploads then needs its own table, owner_videos (owner_id, created_at, video_id), sharded by owner_id (general practice, not in the books).',
        'Popularity: views per video, per region and per day, aggregated from playback logs, drive the CDN placement and on-demand encoding rules in the cost deep dive.',
        'Pipeline state: task and GOP metadata is small and read often, so it lives in memory; video and audio chunks live in blob storage; both are deleted once the video’s processing completes (Xu’s temporary storage).',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Three parts (Xu): the client (computer, phone or smart TV); the CDN, which stores videos and streams them when a user presses play; and API servers for everything else, from feed recommendations, upload URLs and metadata updates to user signup.',
        'Upload components: a load balancer, API servers, the metadata DB and cache, original storage (blob), transcoding servers, transcoded storage (blob), the CDN, a completion queue for transcoding-completion events, and a completion handler, a set of workers that pull those events.',
        'Flow a, the bytes: (1) the client uploads to original storage; (2) transcoding servers fetch the video and transcode it; (3) when they finish, two things happen in parallel: (3a) transcoded files go to transcoded storage and on to the CDN, and (3b) a completion event goes onto the completion queue, from which the completion handler updates the metadata DB and cache; (4) API servers tell the client the video is ready.',
        'Flow b, the metadata: while the file uploads, the client sends its file name, size, format and so on in a parallel request, and API servers update the metadata cache and DB.',
        'The two flows meet only in the video’s metadata row, which the completion handler updates when transcoding ends, so a slow transcode never delays the upload response and a metadata hiccup never loses the uploaded bytes.',
      ],
      diagram: `Client ─flow b: metadata─► LB ─► API servers ─write─► Metadata cache + DB
  │  ▲                                │                       ▲
  │  └──────── 4 video ready ─────────┘                       │ 3b.1 update
  │ 1 upload with pre-signed URL (flow a)                     │
  ▼                                                           │
Original storage                                     Completion handler
  │ 2 fetch                                                   ▲ pull
  ▼                                                           │
Transcoding servers ─3b completion event────────────► Completion queue
  │ 3a store
  ▼
Transcoded storage ─3a.1 distribute─► CDN ─stream─► Viewers`,
    },
    {
      name: 'Video streaming flow',
      points: [
        'Stream, don’t download: downloading copies the whole video to the device before it plays, while streaming loads a little at a time, so playback starts immediately and continues while the rest arrives.',
        'A streaming protocol standardizes that transfer: MPEG-DASH (Dynamic Adaptive Streaming over HTTP), Apple HLS (HTTP Live Streaming), Microsoft Smooth Streaming and Adobe HTTP Dynamic Streaming (HDS). They support different encodings and players, so choose by the clients you must serve (Xu).',
        'Mechanics (Acing 13.9): the media is split into small files with sequence numbers plus a metadata file giving their order and count (a manifest in HLS and DASH terms, general practice, not in the books); the player fetches them in sequence and plays what it has while the rest arrives.',
        'Adaptive quality: every video exists at several resolutions and bitrates, so the player can switch between them as the network changes, automatically or at the viewer’s request.',
        'Path: the API returns metadata and a signed playback URL, and the player pulls segments from the CDN edge server closest to the viewer, so latency is low and the origin sees only cache misses.',
        'Decision: HTTP adaptive streaming of segmented renditions, packaged as HLS for Apple devices and MPEG-DASH for the rest (general practice, not in the books), served from the CDN. Cost: every rendition and packaging is stored and cached separately, and every few seconds of video is another CDN request.',
      ],
    },
    {
      name: 'Deep dive: why transcode',
      points: [
        'A recording device gives the file its own format; to play smoothly on other devices it must be encoded into compatible bitrates and formats. Bitrate is the rate at which bits are processed over time: higher usually means better quality, more processing and a faster connection needed.',
        'Size: raw video is enormous; an hour of HD video recorded at 60 frames per second can take a few hundred GB.',
        'Compatibility: many devices and browsers support only certain formats, so each video is encoded into several.',
        'Bandwidth: send higher resolutions to viewers with fast connections and lower ones to slow connections, and switch automatically or manually as mobile network conditions change.',
        'A format has two parts: the container (.avi, .mov, .mp4), a basket holding the video, audio and metadata; and the codec (H.264, VP9, HEVC), the compression algorithm that shrinks the video while preserving quality.',
        'Decision: encode every upload into a ladder of resolutions and bitrates in widely supported codecs and containers, trimming the ladder for the long tail (cost deep dive). Cost: transcoding is the most CPU-intensive work in the system, and storage per video multiplies with every rendition.',
      ],
    },
    {
      name: 'Deep dive: the transcoding DAG',
      points: [
        'Transcoding is slow and creators differ: some want watermarks, some supply their own thumbnails, some upload HD. Facebook’s streaming video engine models processing as a directed acyclic graph (DAG) of tasks that run in sequence or in parallel, defined by client programmers in configuration files; Xu adopts the same model. Tasks include inspection (good quality, not malformed), video encodings, thumbnails and watermarks.',
        'Preprocessor: splits the video into GOP-aligned chunks (a GOP, group of pictures, is a few seconds of frames that play on their own), including for old clients that cannot split; generates the DAG from the configuration files; and caches GOPs and metadata in temporary storage so a failed encoding can be retried from them.',
        'DAG scheduler: splits the DAG into stages of tasks and puts them in the resource manager’s task queue. Stage 1 separates video, audio and metadata; stage 2 runs video encoding and thumbnail generation on the video and audio encoding on the audio.',
        'Resource manager: a task queue (a priority queue of tasks), a worker queue (a priority queue of worker utilization), a running queue (current task–worker pairs) and a task scheduler, which takes the highest-priority task, picks the best worker, tells it to run the task, records the pair in the running queue and removes it when the job is done.',
        'Task workers run the tasks the DAG defines, and different workers can run different task types. Temporary storage keeps small, hot metadata in memory and video or audio data in blob storage, and frees both once the video is processed; the output is an encoded file such as funny_720p.mp4.',
        'Decision: a configurable DAG over GOP chunks with a priority-driven resource manager. Cost: several queues, a scheduler and temporary storage to operate, and an encoded video exists only once every task in its DAG has finished.',
      ],
      diagram: `Video ─► Preprocessor ─DAG─► DAG scheduler ─stages─► Resource manager
              │ GOPs, metadata     scheduler picks top task │
              ▼                        plus the best worker ▼
      Temporary storage ◄──────── read/write ──────── Task workers
                               encode, thumbnail, watermark │
                                                            ▼
                                             Encoded video (funny_720p.mp4)`,
    },
    {
      name: 'Deep dive: faster uploads and more parallelism',
      points: [
        'Split the upload: sending a video as one unit is inefficient. The client splits it into GOP-aligned chunks and uploads them in parallel, and a failed chunk is resent alone, so an interrupted upload resumes instead of restarting.',
        'Split on the client, with the server as fallback: splitting on the device speeds up the upload, and older clients that cannot split send the whole file for the server to split (Xu’s error playbook).',
        'Upload centers near users: use the CDN as upload centers around the globe, so people in the United States upload to a North American center and people in China to an Asian one.',
        'Parallelism everywhere: when each module waits for the previous one’s output (download, then encode, then upload), nothing overlaps. Message queues between the stages decouple them: the encoding module no longer waits for the download module and processes events from its queue in parallel as they arrive.',
        'Chunks multiply the parallelism (assumption, not in the books): a 6-minute video in ~2-second GOPs is ~180 chunks that many workers can encode at once, so wall-clock time depends on the size of the worker pool rather than the length of the video.',
        'Decision: GOP-chunked parallel uploads to the nearest upload center and queues between every pipeline stage. Cost: chunk bookkeeping on client and server, more queues to run, and a video’s progress spread over many tasks, which makes it harder to trace.',
      ],
    },
    {
      name: 'Deep dive: protecting uploads and videos',
      points: [
        'Pre-signed upload URLs: the client asks the API servers for a URL, and the URL itself grants permission to write the object it identifies, so only authorized users upload, and only to the right place. S3 calls this a pre-signed URL; Azure Blob Storage calls the same feature a Shared Access Signature (Xu).',
        'The API checks the user, the size limit and the format before signing, and a short expiry means a leaked URL works briefly and only for that one object (expiry is general practice; Xu describes only the permission).',
        'Protecting content, since creators fear their originals being stolen (Xu): digital rights management, with Apple FairPlay, Google Widevine and Microsoft PlayReady the three major systems; AES encryption with an authorization policy, decrypted only on playback for authorized users; or visual watermarking, an identifying overlay such as the company logo.',
        'Signed playback URLs (Acing 13.3): the app generates an access token from a secret key, the CDN URL, an expiry and optionally allowed IP ranges or countries; the CDN verifies the signed URL before serving, which stops hotlinking by sites that would make us pay for their viewers. Keys are rotated with an overlap period in which old and new both work.',
        'Encryption at rest is in scope; on a third-party CDN it also keeps the provider from reading the files, at extra cost and latency for encrypting and decrypting (Acing 13.1).',
        'Decision: pre-signed uploads, signed CDN URLs with short expiry, DRM for content that needs it and AES encryption for the rest, with watermarks applied as a DAG task. Cost: key management and rotation, license servers for DRM (general practice, not in the books), and a decryption step on every playback.',
      ],
    },
    {
      name: 'Deep dive: cutting CDN cost',
      points: [
        'At full price the CDN costs ~$150 K a day, and views follow a long tail: a few popular videos are watched constantly, while many others have few or no viewers (Xu).',
        'Serve only the most popular videos from the CDN, and the rest from our own high-capacity storage video servers.',
        'Encode less: unpopular content does not need many encoded versions, and short videos can be encoded on demand when someone asks for them.',
        'Keep regional hits regional: a video popular in one region need not be distributed to the others.',
        'At very large scale, build your own CDN and partner with ISPs (Comcast, AT&T, Verizon…), as Netflix does: servers inside ISP networks sit close to users and cut bandwidth charges, at the price of a giant project.',
        'Decision: popularity-based placement, recomputed regularly from historical viewing data (Xu insists on analyzing those patterns before optimizing), plus on-demand encoding for short, unpopular videos. Cost: long-tail viewers start more slowly from origin servers, that origin fleet must be sized for its share of traffic, and a video that suddenly goes viral must be promoted to the CDN quickly.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'API tier: API servers are stateless, so they scale horizontally behind the load balancer (Xu’s wrap-up).',
        'Metadata: shard the database by video_id and add replicas; the metadata cache absorbs watch-page reads, which at ~290 views/s on average are small next to the bytes.',
        'Transcoding capacity (assumption, not in the books): if encoding all renditions of a 6-minute video costs ~30 CPU-minutes, 500 K videos/day need 15 M CPU-minutes ÷ 1,440 ≈ 10,000 cores busy around the clock, and 10× needs ~100,000. Scale workers from the task-queue depth, and use the priority queue to put short or popular uploads first.',
        'Storage grows by ~55 PB of originals a year: keep fewer renditions of rarely watched videos, and move originals nobody watches to cheaper cold storage, as Xu’s Google Drive design does.',
        'Bandwidth at 10×: ~7 Tbps of average egress (75 PB/day) only a large CDN or ISP partnerships can carry, and ~140 Gbps of uploads spread across regional upload centers.',
        'Hot videos: a viral video is a hot key for metadata and for the CDN; the metadata cache serves its reads and the CDN copies it to every edge, so the origin sees it once per edge.',
      ],
    },
    {
      name: 'Error handling',
      points: [
        'Recoverable errors, such as a video segment that fails to transcode: retry a few times; if the task keeps failing and is judged unrecoverable, return a proper error code to the client (Xu).',
        'Non-recoverable errors, such as a malformed video format: stop every running task for that video and return the error code.',
        'Upload error: retry a few times, chunk by chunk. Split error: clients that cannot split by GOP send the whole video and the server splits it.',
        'Pipeline playbook (Xu): transcoding error, retry; preprocessor error, regenerate the DAG; DAG scheduler error, reschedule the task; resource manager queue down, use a replica; task worker down, retry the task on a new worker, from the GOPs still held in temporary storage.',
        'Serving tier: API servers are stateless, so the load balancer sends requests elsewhere; metadata cache data is replicated several times, so reads go to another node while a replacement starts.',
        'Metadata DB: if the master dies, promote a slave (replica) to master; if a slave dies, read from another and replace it. A crashed completion handler only delays the status update, since the event waits in the queue; handlers must be idempotent because an event can be processed twice (general practice, not in the books).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Uploads: success rate per chunk and per video, resumed uploads, and time from first byte to ready, by region and upload center.',
        'Pipeline: task-queue depth and the age of the oldest task, worker utilization, retries and failures per task type (encode, thumbnail, watermark), and the share of videos that end non-recoverable.',
        'Playback (general practice, not in the books): time to first frame, rebuffering ratio and average delivered bitrate, by device type and CDN edge.',
        'CDN: hit ratio, origin egress from our own video servers, and daily CDN spend against the ~$150 K estimate; Acing also logs CDN misses with low-urgency alerts (13.8).',
        'Metadata tier: p99 of watch-page API calls, cache hit ratio and replica lag. Page on 5xx spikes and on a growing completion-queue backlog, because it means uploaders never hear that their videos are ready.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: API servers for metadata and blob storage plus a CDN for bytes; pre-signed, GOP-chunked uploads to nearby upload centers; a DAG transcoding pipeline with a priority-driven resource manager and queues between stages; adaptive streaming from the CDN; popularity-based CDN placement and on-demand encoding for the long tail.',
        'Tradeoffs accepted: minutes of processing before a video plays, storage multiplied by renditions, slower starts for long-tail videos served from origin, and the operational weight of queues, schedulers and keys.',
        'Live streaming (Xu): it also uploads, encodes and streams, but needs lower latency and perhaps a different streaming protocol, needs less parallelism because small chunks are already processed in real time, and cannot afford error handling that takes long.',
        'Takedowns (Xu): videos that violate copyright or the law, or are pornographic, must be removed; some are caught by the system during upload and others through user flagging. A takedown must also purge the CDN copies and stop issuing signed URLs for the video (general practice, not in the books).',
        'Next steps: scale the database with more shards and replicas, build the popularity pipeline that drives CDN placement, and add creator-specific DAG steps such as custom thumbnails or watermarks.',
      ],
    },
  ],
  summary:
    'YouTube at 5 M DAU means 500 K uploads a day, 150 TB of new video (~55 PB a year) and 25 M views streaming ~7.5 PB a day, which costs ~$150 K a day on a CDN at $0.02/GB. API servers handle metadata while bytes go to blob storage and the CDN. Clients upload GOP-sized chunks in parallel with pre-signed URLs to nearby upload centers, while the metadata is saved in parallel. Transcoding servers run a DAG: a preprocessor splits by GOP and caches chunks, a DAG scheduler stages tasks, and a resource manager matches the highest-priority task to the best worker for encodings, thumbnails and watermarks. Outputs go to transcoded storage and the CDN; completion events in a queue let a handler mark the video ready. Viewers stream adaptive-bitrate segments over DASH or HLS from the nearest edge. Cost comes down by serving only popular videos from the CDN, encoding short unpopular ones on demand and keeping regional hits regional; recoverable errors retry, malformed videos fail fast.',
};

export const practice = {
  prompt:
    'Design a video-sharing service like YouTube. 5 M daily active users watch 5 videos a day, 10% of them upload one 300 MB video daily (1 GB maximum), and viewers worldwide use phones, browsers and smart TVs.',
  stages: [
    {
      q: 'Which features and constraints do you pin down before designing?',
      sample:
        'Upload and watch only, on mobile, web and smart TVs, for 5 M daily users who spend 30 minutes a day, many of them abroad. Videos of up to 1 GB in most formats and resolutions must be encrypted, and we can build on cloud blob storage and a CDN rather than our own. The goals are fast uploads, smooth streaming with switchable quality, high availability and low cost; comments, recommendations and live streaming are out of scope.',
      keywords: [
        ['upload', 'uploading'],
        ['watch', 'stream', 'streaming'],
        ['smart tv', 'mobile', 'devices'],
        ['1 gb', 'size limit'],
        ['encrypted', 'encryption'],
        ['cdn', 'cloud', 'blob storage'],
      ],
    },
    {
      q: 'Estimate the daily storage, the streaming egress and the CDN cost.',
      sample:
        '10% of 5 M users is 500 K uploads a day, and at 300 MB each that is 150 TB of new video a day, about 55 PB a year before replicas and renditions. Viewing is 25 M plays × 0.3 GB = 7.5 PB a day, roughly 0.7 Tbps on average. At $0.02 per GB the CDN alone costs about $150,000 a day, so cost drives the design as much as traffic does.',
      keywords: [
        ['150 tb', 'terabytes'],
        ['55 pb', 'per year'],
        ['7.5 pb', 'egress', 'tbps'],
        ['$150,000', '150 k'],
        ['$0.02 per gb', '0.02'],
      ],
    },
    {
      q: 'Define the upload and watch APIs and say which data lives where.',
      sample:
        'POST /v1/videos returns a video ID and a pre-signed URL, and the client uploads GOP-sized chunks to original storage with it while a parallel request sends the title, size and format. GET /v1/videos/{id} returns the metadata, a status such as processing or ready, and a signed CDN playback URL. Video and rendition rows live in a sharded, replicated metadata database behind a metadata cache; originals and transcoded files sit in blob storage, and popular renditions on the CDN.',
      keywords: [
        ['pre-signed', 'presigned', 'signed url'],
        'metadata',
        ['status', 'ready', 'processing'],
        ['blob storage', 'object storage'],
        ['sharded', 'replicated'],
        'cdn',
      ],
    },
    {
      q: 'Walk through what happens between an upload and the first playback.',
      sample:
        'The client uploads to original storage while API servers save the metadata. Transcoding servers fetch the video and encode it; when they finish, the transcoded files go to transcoded storage and on to the CDN, and in parallel a completion event goes onto the completion queue, where completion handlers update the metadata database and cache. The API then tells the client the video is ready. Viewers get metadata from the API servers and stream segments from the nearest CDN edge using a protocol such as MPEG-DASH or HLS.',
      keywords: [
        ['original storage', 'original'],
        ['transcoding', 'transcode'],
        ['completion queue', 'queue'],
        ['completion handler', 'handler'],
        ['cdn', 'edge'],
        ['dash', 'hls', 'streaming protocol'],
      ],
    },
    {
      q: 'Why must videos be transcoded, and how does the DAG pipeline organize the work?',
      sample:
        'Raw video is huge, devices support different containers and codecs, and viewers need several bitrates so playback can adapt to their bandwidth. A preprocessor splits the video by GOP, builds a DAG from configuration and caches the chunks in temporary storage; the DAG scheduler turns the DAG into stages of tasks such as encoding, thumbnails and watermarks. The resource manager’s task scheduler matches the highest-priority task from the task queue with the best worker from the worker queue and tracks the pair in the running queue, and task workers run the tasks in parallel.',
      keywords: [
        ['bitrate', 'bitrates', 'resolution'],
        ['codec', 'container', 'format'],
        ['dag', 'directed acyclic graph'],
        ['gop', 'group of pictures'],
        ['resource manager', 'task scheduler'],
        ['task queue', 'worker queue', 'running queue'],
      ],
    },
    {
      q: 'How do you cut the CDN bill, and what happens when parts of the pipeline fail?',
      sample:
        'Views follow a long tail, so only popular videos are served from the CDN and the rest from our own high-capacity storage servers; short or unpopular videos are encoded on demand, and regional hits stay in their region. Recoverable errors such as a failed segment transcode are retried a few times, while non-recoverable ones such as a malformed file stop that video’s tasks and return an error code. A dead worker’s task is retried on another worker, queues have replicas, stateless API servers fail over behind the load balancer, and a replica is promoted if the metadata master dies.',
      keywords: [
        ['long tail', 'popular'],
        ['on demand', 'on-demand'],
        ['regional', 'region'],
        ['recoverable', 'retry', 'retried'],
        ['malformed', 'non-recoverable', 'error code'],
        ['promote', 'promoted', 'failover'],
      ],
    },
  ],
  summary:
    'I would keep metadata on API servers and bytes in blob storage and a CDN. At 5 M DAU that is 500 K uploads and 150 TB a day, 7.5 PB of streaming a day and ~$150 K a day of CDN cost. Clients get pre-signed URLs and upload GOP-aligned chunks in parallel to nearby upload centers, sending metadata in a parallel request. Transcoding runs as a DAG: a preprocessor splits by GOP and caches chunks, a scheduler stages tasks, and a resource manager pairs the top-priority task with the best worker for encodings, thumbnails and watermarks, with queues between stages. Results go to transcoded storage and the CDN, and a completion queue and handler mark the video ready. Viewers stream adaptive bitrates over DASH or HLS from the nearest edge with signed URLs, and DRM or AES protects content. I would cut cost by serving only popular videos from the CDN, encoding unpopular short videos on demand and keeping regional videos regional, and retry recoverable errors while failing malformed uploads fast.',
};
