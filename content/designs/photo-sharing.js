/** Design Photo Sharing / Image Feed. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'photo-sharing',
  title: 'Design Photo Sharing / Image Feed',
  category: 'media-files',
  difficulty: 'medium',
  tags: ['cdn', 'object-storage', 'thumbnails', 'feed', 'cache'],
  concepts: [],
  refs: [{ text: 'Acing SDI Ch.12: Flickr' }, { text: 'Alex Xu Vol.1: News Feed' }, { text: 'DDIA Ch.12: Derived Data' }],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design uploading photos, generating thumbnails, displaying user/profile/gallery/feed images, and serving media efficiently.',
      ],
    },
    {
      name: 'Requirements',
      points: [
        'Functional: upload photo, view photo, generate thumbnails, like/comment optionally.',
        'Non-functional: low image latency, durable storage, high read bandwidth, acceptable processing delay.',
      ],
    },
    {
      name: 'Upload path',
      points: [
        'Client obtains signed upload URL and uploads to object storage.',
        'Metadata is created in DB.',
        'A processing job generates thumbnails and possibly moderation results.',
      ],
    },
    {
      name: 'Read path',
      points: ['Feed/gallery API returns metadata and CDN URLs for thumbnails or full images.', 'CDN serves image bytes close to users.'],
    },
    {
      name: 'Data model',
      points: [
        'Photo(id, owner_id, caption, status, original_key), PhotoVariant(photo_id, size, object_key), UserPhotoIndex or FeedItem for listing.',
      ],
    },
    {
      name: 'Caching',
      points: ['Cache hot metadata, profile/gallery pages, and CDN image variants.', 'Use versioned object keys for modified images.'],
    },
    {
      name: 'Failure handling',
      points: [
        'Show processing state if thumbnails are not ready.',
        'Retry failed thumbnail jobs idempotently.',
        'Clean up orphaned uploads.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Serving original images everywhere is simple but wasteful.',
        'Precomputed variants improve latency and bandwidth but cost storage and processing.',
      ],
    },
  ],
  summary:
    'I would store images in object storage, metadata in DB, create thumbnails asynchronously, and serve variants through CDN while caching hot metadata and tracking processing state.',
};
