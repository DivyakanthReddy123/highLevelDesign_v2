/** Design Email Service. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'distributed-email',
  title: 'Design Email Service',
  category: 'infrastructure',
  difficulty: 'medium',
  tags: ['email', 'notification', 'queue', 'templates', 'deliverability'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.2: Email Service' }, { text: 'Acing SDI Ch.9: Notification service' }],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a service that sends transactional and/or marketing emails.',
        'Clarify scale, priority, templates, unsubscribe requirements, provider usage, and whether inbound email is in scope.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Accept email requests, render templates, manage recipients, send through providers, retry failures, handle bounces/complaints, support unsubscribe, and expose delivery status.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Reliable delivery, low latency for transactional emails, high throughput for campaigns, provider failover, deduplication, auditability, and compliance with unsubscribe/privacy rules.',
      ],
    },
    {
      name: 'API design',
      points: [
        'POST /emails with template_id, recipient, variables, idempotency_key, priority.',
        'GET /emails/{id}/status.',
        'POST /unsubscribe and webhook endpoints for provider events.',
      ],
    },
    {
      name: 'Architecture',
      points: [
        'API service validates requests and writes EmailRequest.',
        'Queue separates request intake from sending.',
        'Template renderer creates content.',
        'Sender workers call external providers.',
        'Webhook processor updates status from delivery/bounce/complaint events.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'EmailRequest(id, idempotency_key, recipient, template_id, status, priority, created_at).',
        'Template(id, version, subject, body).',
        'DeliveryEvent(email_id, provider, event_type, timestamp).',
      ],
    },
    {
      name: 'Reliability',
      points: [
        'Use idempotency keys to avoid duplicate sends, priority queues for OTP/password reset, exponential backoff, DLQ, provider failover, and reconciliation against provider event logs.',
      ],
    },
    {
      name: 'Deliverability',
      points: [
        'Track bounces and complaints, suppress bad recipients, respect unsubscribe, warm up sender domains, and monitor provider reputation.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Synchronous sending gives immediate status but couples user requests to provider latency.',
        'Async sending improves resilience but status becomes eventual.',
      ],
    },
    {
      name: '60-second summary',
      points: [
        'I would accept email requests through an API, persist them with idempotency keys, enqueue by priority, render templates, send through workers using provider failover, and process provider webhooks for status.',
        'I would add retries, DLQ, unsubscribe/suppression lists, and delivery monitoring.',
      ],
    },
  ],
  summary:
    'Email service design is mostly a reliable notification pipeline with templates, provider failover, idempotency, webhooks, and compliance concerns.',
};

export const practice = {
  prompt: 'Design a reliable email sending service for transactional and marketing emails.',
  stages: [
    {
      q: 'What should you clarify?',
      sample:
        'Clarify transactional vs marketing, latency requirements, templates, personalization, unsubscribe, provider usage, bounces, and status tracking.',
      keywords: ['transactional', 'marketing', 'templates', 'unsubscribe', 'status'],
    },
    {
      q: 'What architecture would you draw?',
      sample:
        'API accepts requests with idempotency keys, stores email request, enqueues by priority, template renderer creates content, sender workers call providers, and webhook processor updates delivery status.',
      keywords: ['idempotency', 'queue', 'template', 'sender workers', 'webhook'],
    },
    {
      q: 'How do you avoid duplicate or lost emails?',
      sample:
        'Persist requests before enqueueing, use idempotency keys, retry with exponential backoff, use DLQ for poison messages, and process provider webhooks idempotently.',
      keywords: ['persist', 'idempotency', 'retry', 'DLQ', 'webhooks'],
    },
    {
      q: 'What operational concerns matter?',
      sample:
        'Track bounce and complaint rate, provider failures, queue lag, delivery latency, unsubscribe compliance, and suppression lists.',
      keywords: ['bounce', 'complaint', 'provider failures', 'queue lag', 'suppression'],
    },
  ],
  summary:
    'Clarify transactional vs marketing, latency requirements, templates, personalization, unsubscribe, provider usage, bounces, and status tracking. API accepts requests with idempotency keys, stores email request, enqueues by priority, template renderer creates content, sender workers call providers, and webhook processor updates delivery status. Persist requests before enqueueing, use idempotency keys, retry with exponential backoff, use DLQ for poison messages, and process provider webhooks idempotently. Track bounce and complaint rate, provider failures, queue lag, delivery latency, unsubscribe compliance, and suppression lists.',
};
