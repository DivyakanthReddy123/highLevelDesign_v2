/** Design YouTube / Video Upload and Watch. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'youtube',
  title: 'Design YouTube / Video Upload and Watch',
  category: 'media-files',
  difficulty: 'hard',
  tags: ['object-storage', 'cdn', 'transcoding', 'queue', 'metadata'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.1: Design YouTube' }, { text: 'Acing SDI Ch.12: Flickr' }, { text: 'DDIA Ch.11: Stream Processing' }],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Focus on upload, processing, and watch flow.',
        'Clarify whether comments, recommendations, ads, live streaming, and creator analytics are in scope.',
      ],
    },
    {
      name: 'Requirements',
      points: [
        'Functional: upload video, process into multiple resolutions, store metadata, play video, show thumbnails.',
        'Non-functional: high read bandwidth, durable storage, low playback latency, async processing, CDN delivery.',
      ],
    },
    {
      name: 'Upload path',
      points: [
        'Client asks API for an upload session, receives pre-signed multipart URLs, uploads directly to object storage, then commits metadata.',
        'The app server should not proxy all video bytes.',
      ],
      diagram: `Client → Upload API → signed multipart URLs
Client ─────────────► Object Storage
Client → Commit Metadata → Metadata DB → Queue`,
    },
    {
      name: 'Processing path',
      points: [
        'A queue triggers transcoding workers.',
        'Workers generate thumbnails, multiple resolutions, manifests, and moderation results.',
        'Derived objects are stored back in object storage and status is updated.',
      ],
    },
    {
      name: 'Watch path',
      points: [
        'Client requests video metadata and playback manifest.',
        'Video chunks are served from CDN edge.',
        'Origin/object storage is used on cache miss.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Video(id, owner_id, title, status), VideoAsset(video_id, resolution, codec, object_key), Thumbnail(video_id, object_key), UploadSession, ProcessingJob.',
      ],
    },
    {
      name: 'Bottlenecks',
      points: [
        'Large bandwidth, hot viral videos, transcoding queues, failed uploads, CDN cache miss spikes, metadata DB hot rows, and expensive reprocessing.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Direct upload improves scalability but adds state handling.',
        'Async processing improves upload latency but requires processing status.',
        'CDN improves playback but introduces invalidation and access-control complexity.',
      ],
    },
  ],
  summary:
    'I would separate metadata APIs from large byte transfer, upload videos directly to object storage, process/transcode asynchronously through queues, store derived assets, and serve playback through CDN with careful monitoring of processing lag and CDN/origin load.',
};

export const practice = {
  prompt: 'Design a simplified YouTube-like video upload and watch system.',
  stages: [
    {
      q: 'What should be in scope?',
      sample:
        'Focus on upload, transcoding, metadata, thumbnails, and video playback. Exclude comments, ads, recommendations, and live streaming unless asked.',
      keywords: ['upload', 'transcoding', 'metadata', 'playback', 'out of scope'],
    },
    {
      q: 'How should upload work?',
      sample:
        'Create upload session, issue pre-signed multipart URLs, upload directly to object storage, then commit metadata and enqueue processing.',
      keywords: ['upload session', 'pre-signed', 'multipart', 'object storage', 'metadata'],
    },
    {
      q: 'How is video processed?',
      sample:
        'Queue jobs for transcoding workers to generate resolutions, thumbnails, and manifests. Store derived assets and update status.',
      keywords: ['queue', 'transcoding', 'resolutions', 'thumbnails', 'manifest'],
    },
    {
      q: 'How is playback served?',
      sample:
        'The watch API returns metadata and manifest URLs. Video chunks and thumbnails are served through CDN, with origin fallback to object storage.',
      keywords: ['watch API', 'manifest', 'CDN', 'chunks', 'origin'],
    },
  ],
  summary:
    'Focus on upload, transcoding, metadata, thumbnails, and video playback. Exclude comments, ads, recommendations, and live streaming unless asked. Create upload session, issue pre-signed multipart URLs, upload directly to object storage, then commit metadata and enqueue processing. Queue jobs for transcoding workers to generate resolutions, thumbnails, and manifests. Store derived assets and update status. The watch API returns metadata and manifest URLs. Video chunks and thumbnails are served through CDN, with origin fallback to object storage.',
};
