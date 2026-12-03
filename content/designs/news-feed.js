/** Design News Feed / Instagram Feed. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'news-feed',
  title: 'Design News Feed / Instagram Feed',
  category: 'web-social',
  difficulty: 'hard',
  tags: ['news feed', 'fanout', 'ranking', 'cache', 'timeline'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.1: News Feed System' }, { text: 'Acing SDI Ch.16: News Feed' }],
  steps: [
    {
      name: 'Frame the problem',
      points: [
        'A news feed shows a personalized list of posts from people/pages a user follows, ranked by time or relevance.',
        'The two major flows are publishing a post and reading the feed.',
      ],
    },
    {
      name: 'Clarify requirements',
      points: [
        'Ask whether feed is chronological or ranked, whether media is included, whether likes/comments are in scope, how many posts per page, whether private accounts exist, and whether celebrity accounts need special handling.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Feed reads should be low latency.',
        'Post publishing should be durable.',
        'The system should handle users with many followers and users following many accounts.',
        'Availability is important, while feed consistency can often be eventual.',
      ],
    },
    {
      name: 'Core entities',
      points: [
        'User, FollowEdge, Post, Media, FeedItem, Like, Comment.',
        'For the guided answer, focus on User, FollowEdge, Post, and FeedItem.',
        'Media can live in object storage/CDN and be referenced by post metadata.',
      ],
    },
    {
      name: 'API design',
      points: [
        'POST /posts creates a post.',
        'GET /feed?cursor= loads a page of feed items.',
        'GET /users/{id}/posts loads a profile timeline.',
        'POST /follow and DELETE /follow update the graph.',
        'Likes/comments can be separate APIs if in scope.',
      ],
    },
    {
      name: 'Feed generation strategies',
      points: [
        'Fanout-on-read: compute feed when user opens it by fetching posts from followed users.',
        'Good for users who follow few accounts but can be slow for many follows.',
        'Fanout-on-write: precompute feed items for followers when a post is created.',
        'Good for fast reads but expensive for users with many followers.',
      ],
    },
    {
      name: 'Hybrid strategy',
      points: [
        'Use fanout-on-write for normal users and fanout-on-read for celebrities or very high-follower accounts.',
        'This avoids pushing one celebrity post to millions of inboxes immediately.',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Post service stores post metadata.',
        'Media service stores images/videos in object storage and CDN.',
        'Feed fanout workers consume post events and write feed items to follower feed stores.',
        'Feed read service reads precomputed feed items, hydrates post/user data, and returns a page.',
      ],
      diagram: `Create post:
Client → Post Service → Post DB → Post Event Queue
                           ↓
                     Fanout Workers
                           ↓
                    Feed Store per user

Read feed:
Client → Feed Service → Feed Store → Post/User Cache → Response
Media URLs → CDN/Object Storage`,
    },
    {
      name: 'Write path',
      points: [
        'When a user posts, store post metadata and media references.',
        'Emit a post-created event.',
        'Fanout workers fetch follower IDs and insert feed items into follower feed stores.',
        'For high-follower authors, mark them for pull-time merge instead of full fanout.',
      ],
    },
    {
      name: 'Read path',
      points: [
        'When a user opens feed, read feed item IDs from the user feed store, fetch/hydrate post metadata from cache or DB, attach media URLs, and return a cursor.',
        'If using hybrid, merge celebrity/recent pull-time posts before ranking.',
      ],
      diagram: `Open feed
  ↓
Feed Service
  ↓
Read feed item IDs from Feed Store
  ↓
Hydrate posts/users from Cache/DB
  ↓
Merge pull-time celebrity posts if needed
  ↓
Rank / paginate → response`,
    },
    {
      name: 'Storage model',
      points: [
        'Post DB stores canonical posts.',
        'Feed store stores user_id → ordered list of post IDs or feed item records.',
        'Graph store stores follow edges.',
        'Cache hot user profiles, post metadata, and first page feed where useful.',
      ],
    },
    {
      name: 'Ranking',
      points: [
        'Start with reverse chronological order if the interviewer wants simplicity.',
        'For ranked feed, score candidates using freshness, relationship strength, engagement, content type, and negative feedback.',
        'Ranking can be a later layer after candidate generation.',
      ],
    },
    {
      name: 'Scaling bottlenecks',
      points: [
        'Fanout for users with millions of followers, feed storage size, hot first-page reads, media delivery, and follow graph queries are major bottlenecks.',
        'Queues and worker pools smooth fanout spikes.',
      ],
    },
    {
      name: 'Consistency tradeoffs',
      points: [
        'Feed can be eventually consistent.',
        'A post may not appear instantly for every follower.',
        'For own profile timeline, the author should see the post immediately from Post DB even if fanout is still running.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'If fanout workers lag, feed becomes stale but reads still work.',
        'Track fanout lag.',
        'Failed fanout tasks should retry and go to DLQ if repeatedly failing.',
        'If ranking service fails, fall back to chronological feed.',
      ],
    },
    {
      name: 'Common mistakes',
      points: [
        'Common mistakes: choosing pure fanout-on-write without celebrity handling, storing media blobs in the main DB, ignoring feed pagination, and assuming strong consistency is required for every feed item.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would design news feed around two flows: create post and read feed.',
        'Posts are stored in Post DB and media goes to object storage/CDN.',
        'A post-created event triggers fanout workers that precompute feed items for normal followers.',
        'For celebrity authors, I would avoid massive fanout and merge their posts at read time.',
        'Feed reads fetch ordered feed item IDs, hydrate from cache/DB, and return paginated results.',
        'Consistency is eventual, with monitoring on fanout lag and fallback to chronological feed if ranking fails.',
      ],
    },
  ],
  summary:
    'News feed design centers on fanout strategy, feed storage, media delivery, ranking, eventual consistency, and celebrity/hot-user handling.',
};

export const practice = {
  prompt: 'Design Instagram/Twitter news feed.',
  stages: [
    {
      q: 'What are the main requirements?',
      sample: 'Create posts, follow users, fetch feed, rank/feed freshness, low latency feed reads, high availability.',
      keywords: ['posts', 'follow', 'feed', 'low latency', 'availability'],
    },
    {
      q: 'Read-heavy or write-heavy?',
      sample: 'Read-heavy. Users open/refresh feeds more often than they create posts.',
      keywords: ['read-heavy', ['refresh', 'open', 'reads']],
    },
    {
      q: 'Which feed generation options exist?',
      sample: 'Fanout on write, fanout on read, or hybrid. Hybrid is common for celebrity/high-follower accounts.',
      keywords: ['fanout on write', 'fanout on read', 'hybrid'],
    },
    {
      q: 'Where do you use async processing?',
      sample: 'Post creation triggers a queue for fanout workers, ranking updates, notifications, and search/index updates.',
      keywords: ['queue', 'fanout workers', 'async'],
    },
  ],
  summary:
    'Create posts, follow users, fetch feed, rank/feed freshness, low latency feed reads, high availability. Read-heavy. Users open/refresh feeds more often than they create posts. Fanout on write, fanout on read, or hybrid. Hybrid is common for celebrity/high-follower accounts. Post creation triggers a queue for fanout workers, ranking updates, notifications, and search/index updates.',
};
