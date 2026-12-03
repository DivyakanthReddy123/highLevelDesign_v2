/** Design Google Drive / File Storage. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'google-drive',
  title: 'Design Google Drive / File Storage',
  category: 'media-files',
  difficulty: 'hard',
  tags: ['object-storage', 'metadata', 'signed-urls', 'sync', 'sharing'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.1: Design Google Drive' },
    { text: 'Alex Xu Vol.2: S3-like Object Storage' },
    { text: 'DDIA Ch.5: Replication' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design file upload, download, folder metadata, sharing, and sync.',
        'Clarify file size, collaboration needs, versioning, offline sync, and permissions.',
      ],
    },
    {
      name: 'Requirements',
      points: [
        'Functional: upload/download files, folders, sharing permissions, file metadata, version history.',
        'Non-functional: durability, availability, resumable upload, secure access, efficient sync.',
      ],
    },
    {
      name: 'Architecture',
      points: [
        'Metadata service stores folder tree, permissions, and file versions.',
        'Object storage stores file bytes.',
        'Sync service tracks changes and notifies clients.',
      ],
      diagram: `Client → Metadata API → Metadata DB
Client → signed URL → Object Storage/CDN
Metadata Events → Sync/Notification Service`,
    },
    {
      name: 'Upload flow',
      points: [
        'Client creates upload session, uploads chunks directly to object storage, then commits file metadata and version.',
        'Failed multipart uploads are cleaned up later.',
      ],
    },
    {
      name: 'Download flow',
      points: ['App checks permission and returns a signed URL or CDN URL.', 'Large downloads should not flow through the app server.'],
    },
    {
      name: 'Sharing and permissions',
      points: [
        'Store ACLs or sharing records in metadata DB.',
        'Always authorize before issuing signed URLs.',
        'Revocation may require short URL TTLs or CDN token invalidation.',
      ],
    },
    {
      name: 'Versioning and sync',
      points: [
        'Each update creates a new file version and change event.',
        'Clients sync by asking for changes after a cursor or checkpoint.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Strong consistency is useful for permissions and metadata.',
        'File byte storage can be object-based and eventually replicated.',
        'Sync is complex due to conflicts and offline edits.',
      ],
    },
  ],
  summary:
    'I would keep metadata and permissions in a database, store file bytes in object storage, use signed URLs for upload/download, support multipart uploads, and emit change events for sync and notifications.',
};

export const practice = {
  prompt: 'Design a file storage service like Google Drive at a simplified interview level.',
  stages: [
    {
      q: 'What are the core components?',
      sample:
        'Metadata service for file/folder/version/permission records, object storage for bytes, upload service for sessions, and sync/notification service for changes.',
      keywords: ['metadata', 'object storage', 'upload session', 'permissions', 'sync'],
    },
    {
      q: 'How do uploads scale?',
      sample:
        'Use pre-signed multipart upload URLs so clients send bytes directly to object storage. Commit metadata after upload completes.',
      keywords: ['pre-signed', 'multipart', 'direct upload', 'object storage', 'commit'],
    },
    {
      q: 'How do downloads stay secure?',
      sample:
        'App checks permission first, then returns short-lived signed URLs or signed CDN cookies. Use short TTLs for revocation sensitivity.',
      keywords: ['permission', 'short-lived', 'signed URL', 'CDN', 'revocation'],
    },
    {
      q: 'What tradeoffs matter?',
      sample:
        'Metadata needs stronger consistency than file byte replication. Direct upload scales well but requires cleanup of abandoned multipart uploads.',
      keywords: ['metadata consistency', 'replication', 'direct upload', 'cleanup'],
    },
  ],
  summary:
    'Metadata service for file/folder/version/permission records, object storage for bytes, upload service for sessions, and sync/notification service for changes. Use pre-signed multipart upload URLs so clients send bytes directly to object storage. Commit metadata after upload completes. App checks permission first, then returns short-lived signed URLs or signed CDN cookies. Use short TTLs for revocation sensitivity. Metadata needs stronger consistency than file byte replication. Direct upload scales well but requires cleanup of abandoned multipart uploads.',
};
