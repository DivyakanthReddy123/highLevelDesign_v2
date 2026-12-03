/** Design Notification System. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'notification-system',
  title: 'Design Notification System',
  category: 'web-social',
  difficulty: 'medium',
  tags: ['notification', 'queue', 'email', 'push', 'sms', 'templates'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.1: Notification System' }, { text: 'Acing SDI Ch.9: Notification/Alerting Service' }],
  steps: [
    {
      name: 'Frame the problem',
      points: [
        'A notification system sends messages to users through channels like push, email, SMS, or in-app notifications.',
        'The key challenge is reliable async delivery with user preferences, templates, retries, and provider failures.',
      ],
    },
    {
      name: 'Clarify requirements',
      points: [
        'Ask which channels are required, whether notifications are transactional or promotional, whether users can unsubscribe, whether templates are dynamic, and whether ordering/priority matters.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Transactional notifications like OTP or password reset need low latency and high reliability.',
        'Marketing notifications need throughput, scheduling, and unsubscribe compliance.',
        'The system should avoid duplicate sends.',
      ],
    },
    {
      name: 'API design',
      points: [
        'POST /notifications with recipient, channel or channel preference, template_id, variables, priority, idempotency_key.',
        'GET /notifications/{id}/status returns delivery state.',
        'Webhooks receive provider delivery events.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'NotificationRequest(id, user_id, channel, template_id, variables, priority, status, idempotency_key).',
        'Template(id, version, subject/body).',
        'UserPreference(user_id, allowed_channels, quiet_hours).',
        'DeliveryEvent(notification_id, provider, status, timestamp).',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Producer services call notification API.',
        'The service validates preferences and template variables, persists a request, enqueues a job by priority/channel, workers render templates and call providers, and webhook processors update status.',
      ],
      diagram: `Producer Service
  ↓
Notification API → Notification DB
  ↓ enqueue
Priority Queues by channel
  ↓
Workers → Email/SMS/Push Providers
  ↓ webhooks
Delivery Event Processor → Status DB`,
    },
    {
      name: 'Request flow',
      points: [
        'A service requests a notification with an idempotency key.',
        'Notification service validates recipient and preferences, stores request, and enqueues the job.',
        'The API returns accepted rather than waiting for provider completion.',
      ],
    },
    {
      name: 'Worker flow',
      points: [
        'Worker pulls job, renders template, checks preferences/quiet hours, calls provider, records attempt, and updates status.',
        'Temporary failures are retried with exponential backoff.',
        'Permanent failures are marked failed.',
      ],
      diagram: `Worker pulls job
  ↓
Render template
  ↓
Check preferences / quiet hours
  ↓
Call provider
  ├─ success → delivered/sent
  ├─ temporary failure → retry with backoff
  └─ permanent failure → failed/DLQ`,
    },
    {
      name: 'Priority and channels',
      points: [
        'Separate queues by priority and channel.',
        'OTP/password-reset push or SMS should not be stuck behind millions of marketing emails.',
        'Channel-specific workers scale independently.',
      ],
    },
    {
      name: 'Templates',
      points: [
        'Templates should be versioned.',
        'Store variables separately from template content so changes can be audited.',
        'Validate required variables before enqueueing to avoid worker-time failures.',
      ],
    },
    {
      name: 'Idempotency and duplicates',
      points: [
        'Use idempotency keys from producers so retries do not create duplicate notifications.',
        'Workers should also be idempotent because queue delivery is usually at-least-once.',
      ],
    },
    {
      name: 'Provider failures',
      points: [
        'Use multiple providers for critical channels if needed.',
        'On provider failure, retry, fail over, or degrade depending on notification type.',
        'Track provider-specific error rates.',
      ],
    },
    {
      name: 'User preferences and compliance',
      points: [
        'Respect unsubscribe, quiet hours, channel preferences, and suppression lists.',
        'Transactional messages may have different rules than promotional messages.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Monitor queue depth, delivery latency, provider error rate, retry count, DLQ size, unsubscribe rate, bounce rate, and duplicate-suppression count.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'If workers are down, jobs remain queued.',
        'If provider is down, retry or switch provider.',
        'If template rendering fails, send to DLQ with enough context to debug.',
      ],
    },
    {
      name: 'Common mistakes',
      points: [
        'Common mistakes: sending synchronously in producer request path, ignoring user preferences, not using idempotency keys, mixing OTP and marketing queues, and not processing provider webhooks.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would design notifications as an async pipeline.',
        'Producers call Notification API with template, recipient, priority, and idempotency key.',
        'The service persists the request, checks preferences, and enqueues by channel/priority.',
        'Workers render templates and call providers with retries and DLQ.',
        'Provider webhooks update delivery status.',
        'I would separate transactional and marketing traffic, respect unsubscribe/quiet hours, and monitor queue lag and provider failures.',
      ],
    },
  ],
  summary:
    'Notification system design is an async delivery pipeline with templates, user preferences, priority queues, idempotency, provider retries, and delivery tracking.',
};

export const practice = {
  prompt: 'Design a reliable async notification pipeline for email/SMS/push.',
  stages: [
    {
      q: 'What should be synchronous vs asynchronous?',
      sample:
        'The product action should enqueue a notification request and return quickly. Template rendering, provider calls, retries, and delivery tracking can run asynchronously.',
      keywords: ['enqueue', 'asynchronous', 'template', 'provider'],
    },
    {
      q: 'How do you avoid duplicate notifications?',
      sample:
        'Use notification_id or idempotency key, deduplicate before provider calls, and store send status so retries do not resend completed notifications.',
      keywords: ['notification_id', 'idempotency', 'deduplicate', 'send status'],
    },
    {
      q: 'How should provider failures be handled?',
      sample: 'Use timeouts, retries with exponential backoff and jitter, provider fallback if available, and DLQ after max attempts.',
      keywords: ['timeouts', 'backoff', 'jitter', 'provider fallback', 'DLQ'],
    },
    {
      q: 'What metrics matter?',
      sample:
        'Queue lag, send success rate, provider latency/error rate, retry count, DLQ growth, duplicate suppression count, and end-to-end delivery latency.',
      keywords: ['queue lag', 'success rate', 'provider latency', 'DLQ', 'delivery latency'],
    },
  ],
  summary:
    'The product action should enqueue a notification request and return quickly. Template rendering, provider calls, retries, and delivery tracking can run asynchronously. Use notification_id or idempotency key, deduplicate before provider calls, and store send status so retries do not resend completed notifications. Use timeouts, retries with exponential backoff and jitter, provider fallback if available, and DLQ after max attempts. Queue lag, send success rate, provider latency/error rate, retry count, DLQ growth, duplicate suppression count, and end-to-end delivery latency.',
};
