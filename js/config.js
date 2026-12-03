/*
  Central configuration only. UI code reads from here instead of hardcoding ids/labels.
  To change homepage cards, section labels, review intervals, or storage version, edit this file.
*/
window.HLD_CONFIG = {
  storageKey: 'hld-mastery-premium-v7-ui-polish',
  appVersion: 'batch8-pwa-export',
  defaultState: {
    section: 'home',
    filter: 'all',
    streak: 4,
    todayCount: 7,
    progress: {},
    lastId: 'queue-vs-pubsub-vs-stream',
    openGroups: {},
    practiceFilter: 'all',
    mobilePanelOpen: false
  },
  sections: {
    home: { label: 'Home' },
    fundamentals: { label: 'Learn', sidebarTitle: 'Learning Path' },
    practice: { label: 'Practice', sidebarTitle: 'Practice Questions' },
    guided: { label: 'Guided', sidebarTitle: 'Guided Systems' }
  },
  // Homepage cards. If an id is missing, the app safely falls back to the first fundamentals.
  homeTopicIds: ['cache-aside', 'cache-stampede', 'cdn-invalidation', 'signed-urls', 'object-storage', 'media-upload-pipeline'],
  learningOrder: [
    { id: 'interview-flow', label: 'Interview Flow', categories: ['Interview Flow'] },
    { id: 'estimation', label: 'Estimation', categories: ['Estimation'] },
    { id: 'core-scaling', label: 'Core Scaling', categories: ['Core Scaling'] },
    { id: 'scaling', label: 'Scaling', categories: ['Scaling'] },
    { id: 'caching', label: 'Caching', categories: ['Caching'] },
    { id: 'databases', label: 'Databases', categories: ['Databases'] },
    { id: 'distributed-data', label: 'Distributed Data', categories: ['Distributed Data'] },
    { id: 'async', label: 'Async', categories: ['Async', 'Messaging'] },
    { id: 'api-protection', label: 'API Protection', categories: ['API Protection'] },
    { id: 'reliability', label: 'Reliability', categories: ['Reliability'] },
    { id: 'api-design', label: 'API Design', categories: ['API Design'] },
    { id: 'distributed-systems', label: 'Distributed Systems', categories: ['Distributed Systems'] },
    { id: 'feeds-notifications', label: 'Feeds/Notifications', categories: ['Feeds/Notifications'] },
    { id: 'operations', label: 'Operations', categories: ['Operations'] }
  ],
  categoryOrder: [
    'Interview Flow','Estimation','Core Scaling','Scaling','Caching','Databases','Distributed Data',
    'Messaging','Async','API Protection','Reliability','API Design','Distributed Systems','Feeds/Notifications','Operations'
  ],
  reviewLabels: [
    { label: 'Again', delay: '< 1 min', score: .25, tone: 'again' },
    { label: 'Hard', delay: '6 min', score: .5, tone: 'again' },
    { label: 'Good', delay: '1 day', score: .75, tone: '' },
    { label: 'Easy', delay: '4 days', score: 1, tone: 'easy' }
  ],
  // If a card does not explicitly provide related systems, these defaults are used.
  relatedSystemMap: {
    cache: ['URL Shortener','News Feed','Product Catalog'],
    cdn: ['YouTube','Google Drive','Photo Sharing'],
    'load-balancer': ['URL Shortener','API Gateway','News Feed'],
    'consistent-hashing': ['URL Shortener','Key-Value Store','News Feed'],
    sharding: ['Key-Value Store','Ticket Booking','News Feed'],
    replication: ['Chat','Key-Value Store','Database'],
    'object-storage': ['Google Drive','YouTube','Photo Sharing'],
    'signed-urls': ['Google Drive','CDN','Private Media'],
    'media-upload-pipeline': ['YouTube','Google Drive','Photo Sharing'],
    'search-indexing': ['Autocomplete','Product Search','Log Search']
  }
};
