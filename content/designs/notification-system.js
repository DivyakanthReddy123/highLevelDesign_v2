/** Design a notification system for push, SMS and email (Xu Vol. 1 ch. 10, Acing ch. 9). */
export const guided = {
  id: 'notification-system',
  title: 'Design a Notification System',
  category: 'web-social',
  difficulty: 'medium',
  tags: ['push', 'SMS', 'email', 'message queues', 'retries', 'templates'],
  concepts: [
    'back-of-envelope',
    'message-queues',
    'bulkheads-load-shedding',
    'delivery-semantics',
    'idempotent-consumers',
    'retries-backoff',
    'dead-letter-queue',
    'transactional-outbox',
    'cache-aside',
    'rate-limiting',
  ],
  refs: [
    { src: 'xu1', ch: 10 },
    { src: 'acing', ch: 9, sec: '9.3' },
    { src: 'acing', ch: 9, sec: '9.9' },
    { src: 'acing', ch: 9, sec: '9.5' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Channels (Xu’s scope): mobile push to iOS and Android, SMS and email, reaching iOS devices, Android devices and laptops or desktops. Acing’s broader service also covers browser, automated phone-call and in-app channels.',
        'Triggers: client applications and other services send notifications through an API, and some notifications are scheduled on the server side.',
        'Users can opt out, and an opted-out user receives nothing on that channel.',
        'Volume: 10 M push notifications, 1 M SMS messages and 5 M emails per day.',
        'Out of scope: building the delivery networks themselves (we call APNs, FCM and SMS and email providers), analytics beyond event tracking, and uptime alerting, which cannot run on the infrastructure it monitors (Acing 9.1).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Soft real time: deliver as soon as possible, but a short delay under heavy load is acceptable (Xu). Acing aims for delivery within seconds.',
        'Never lose a notification: it may arrive late or out of order, but it must arrive (Xu). Occasional duplicates are tolerated and kept rare.',
        'Availability: senders must always be able to submit; Acing targets five 9s for this shared service.',
        'Fault tolerance: a recipient who is unreachable gets the notification at the next opportunity (Acing).',
        'Security and privacy: only authenticated, authorized senders may send, and every recipient can opt out.',
        'Extensibility: adding or replacing a third-party provider, or a whole channel, must not require a redesign (Xu).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Average rates: push 10 M ÷ 86,400 s ≈ 116/s, email 5 M ÷ 86,400 s ≈ 58/s, SMS 1 M ÷ 86,400 s ≈ 12/s, so 16 M a day is ≈ 185/s in total.',
        'That average fits on one server; the design is driven by bursts, slow providers and isolation, not by average QPS.',
        'Burst (assumption, not in the books): a breaking-news push to all 10 M devices within 10 minutes is 10 M ÷ 600 s ≈ 17 K/s, about 140× the push average. Queues absorb it and workers drain it.',
        'Workers (Little’s law, assuming ~100 ms per provider call): 17 K/s × 0.1 s ≈ 1,700 calls in flight across the push workers during that burst.',
        'Notification log (assuming ~1 KB per record): 16 M × 1 KB ≈ 16 GB a day, about 6 TB a year.',
        'At Acing’s scale (billions a day, up to 1 MB each), full payloads would be petabytes a day, which is why events carry IDs and parameters instead of content.',
      ],
    },
    {
      name: 'Channels, providers and contact info',
      points: [
        'iOS push: our server acts as the provider and sends Apple Push Notification service (APNs) a request with the device token (the unique identifier for pushing to that device) and a JSON payload; APNs delivers it to the device.',
        'Android push goes through Firebase Cloud Messaging (FCM) the same way. SMS goes through a provider such as Twilio or Nexmo, and email through a service such as SendGrid or Mailchimp, which offer better delivery rates and analytics than running our own mail servers.',
        'Providers must be pluggable: FCM is unavailable in China, where alternatives such as JPush or PushY are used (Xu). Acing gives each channel its own service because each speaks its own protocol (SMTP for email; HTTP, SMTP or SMPP for SMS gateways), and only that service calls its provider.',
        'Contact info gathering: when a user installs the app or signs up, the API servers store the email address and phone number in the user table and each device token in the device table.',
        'One user can have several devices, so one push becomes one request per registered device token. If the app was uninstalled or the account closed, the channel service drops the request and the stale address is cleaned up later (Acing 9.9).',
      ],
    },
    {
      name: 'API',
      points: [
        'Send: POST /v1/notifications { eventId, to: [{ userId }] or addressGroupId, channels[], category, templateId, params, priority, sendAt? } → 202 { notificationId }. One interface for every channel (Acing); 202 means queued, not delivered.',
        'Xu shows per-channel endpoints instead; its email example is printed under the path /v/sms/send, a slip, so name it /v1/email/send.',
        'Status: GET /v1/notifications/{id} → { status: scheduled | in progress | sent | failed, retryCount }, so a sender can check before sending again (Acing).',
        'Supporting APIs: CRUD on /v1/templates, POST /v1/schedules for periodic notifications, PUT /v1/users/{id}/settings { channel, category, optIn }, an unsubscribe endpoint behind the link in every notification, and GET /v1/users/{id}/notifications?since= so an app can pull what it missed (Acing).',
        'Access: these APIs are internal or for verified clients only, to prevent spam. Push APIs are protected by an appKey/appSecret pair (Xu), and the frontend authenticates senders with OAuth 2.0 and OpenID Connect (Acing).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'user(user_id, email, phone_number, …) and device(device_id, user_id, device_token, last_logged_in_at) hold the contact data from the gathering flow; one user has many devices.',
        'notification_setting(user_id, channel, opt_in) comes from Xu; key it by (user_id, channel, category), because Acing makes category a required field so users can mute marketing without muting order updates.',
        'notification_log(notification_id, event_id, user_id, channel, template_id, params, status, retry_count, created_at, updated_at) records every accepted notification and its state. It is the source of truth for retries, dedupe and status lookups.',
        'template(template_id, version, channel, body with placeholders, owner, updated_at) and address_group(group_id, name, members) belong to the template and address group services (Acing).',
        'Stores: user, device, settings and templates are small, relational and read on every send, so a relational database sits behind a cache (Xu caches user info, device info and templates). The log takes ~16 M inserts a day plus status updates; a key-value or wide-column store keyed by notification_id, with an index on (user_id, created_at) for the missed-notifications pull, fits it (our choice; the books do not name one).',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Xu starts with one notification server between services 1…N (billing reminders, delivery updates, cron jobs) and the providers. It has three problems: a single point of failure, no way to scale the database, cache and processing separately, and a performance bottleneck, because rendering HTML and waiting on providers is slow and peaks overload it.',
        'The fix: move the database and cache out, run many notification servers with automatic horizontal scaling, and decouple the stages with message queues.',
        'Notification servers authenticate and rate-limit callers, validate email addresses and phone numbers, read user info, device tokens, settings and templates from the cache or database, persist the notification, and enqueue one event per recipient and channel.',
        'One queue per channel (iOS push, Android push, SMS, email): queues buffer bursts, and an outage at one provider backs up only its own queue.',
        'Workers pull events and call APNs, FCM or the SMS and email providers, which deliver to devices; delivery and engagement events go to an analytics service.',
        'Acing’s version of the same pipeline: a frontend (API gateway) hands requests to a backend whose producers write to a Kafka topic and return 200 at once; consumers expand each notification into one event per destination on per-channel topics, each read by that channel’s service.',
      ],
      diagram: `Services 1…N ─send─► LB ─► Notification servers (auth, rate limit, validate)
Cache/DB ◄─user, token, settings, template─┤
Notification log ◄─persist (pending)───────┤
                                           │ enqueue per channel
      ┌────────────────┬────────────────┬──┴─────────────┐
      ▼                ▼                ▼                ▼
 iOS PN queue    Android queue      SMS queue       Email queue
      │                │                │                │
   Workers          Workers          Workers          Workers ─► Analytics
      │                │                │                │
     APNs             FCM          SMS provider    Email provider
      ▼                ▼                ▼                ▼
 iOS devices    Android devices       Phones          Inboxes
Failed send: back on its queue for N retries, then dead-letter queue + alert`,
    },
    {
      name: 'Deep dive: reliability without exactly-once',
      points: [
        'Rule: notifications may be delayed or reordered, never lost (Xu). Every accepted notification is first written to the notification log, then enqueued, and workers record each outcome in the log.',
        'The log write and the enqueue are two separate writes. If a server dies between them, a sweeper re-enqueues rows still pending after a timeout; a transactional outbox does the same job (beyond the books).',
        'Exactly once is not achievable: if a worker crashes after the provider accepted a message but before it records success, the retry sends the message again. Xu’s answer to “exactly once?” is no.',
        'Dedupe by event ID (Xu): before sending, a worker checks whether the event ID was already processed; if so it drops the event, otherwise it sends and records the ID. Senders supply the ID, so a retried request is caught too (Acing asks the service to detect duplicate requests).',
        'Client side (Acing 9.10): browser and in-app notifications are both pushed and pulled, so the client keeps the IDs it has already displayed (in localStorage or SQLite) and skips repeats.',
        'Decision: at-least-once delivery from a persisted log, with event-ID dedupe in the workers and on clients. Cost: one extra write per notification, and a rare duplicate when a crash falls between the provider call and the dedupe record.',
      ],
    },
    {
      name: 'Deep dive: retries and failed deliveries',
      points: [
        'Xu’s retry mechanism: if a provider fails to send, the event goes back on the queue and workers retry it a predefined number of times; if the problem persists, developers are alerted.',
        'Acing separates the causes: one recipient is unreachable (network trouble, device off), the provider itself is down, the app was uninstalled or the account closed (drop the request), or a notification for a blocked category got through (a bug: raise a low-urgency alert).',
        'Unreachable recipient: increment a retry count on the event and produce it to the channel’s dead-letter queue; the channel service consumes that queue and retries. After 3 failed attempts, log the failure and mark the recipient uncontactable so later sends skip them.',
        'Provider down (503s on every request): fire a high-urgency alert and retry the same event with exponential backoff, widening the interval each time; the channel’s queue holds the backlog meanwhile.',
        'A device that was switched off catches up by calling the missed-notifications endpoint when it is ready to receive again (Acing).',
        'Decision: bounded retries through a dead-letter queue, backoff for provider outages, and uncontactable marking. Cost: retried notifications arrive late, so time-sensitive ones such as login codes need an expiry (beyond the books), and every retry relies on dedupe to stay safe.',
      ],
    },
    {
      name: 'Deep dive: templates and addressee groups',
      points: [
        'Templates (Xu): many notifications share one format, so a template holds the preformatted body with parameters such as [ITEM NAME] and [DATE], plus styling and tracking links. Benefits: a consistent format, fewer mistakes and less time per notification.',
        'Template service (Acing): senders create and edit templates, while the job constructor, which holds the logic shared by all channel services, only reads them. An event then carries just the template ID, the personalized key-value pairs and the destination.',
        'Why events must stay small: Acing’s example of 1 B notifications a day at 1 MB each would push 1 PB a day through Kafka, about 7 PB for a week of retention (Acing rounds this to ~10 PB). Large attachments go to an object store, and events carry object IDs.',
        'Addressee groups (Acing): a sender names a group instead of listing millions of destinations. The backend asks the address group service for the count, fetches members in index-range batches through request and response topics (a choreography saga), and produces one event per member.',
        'Freeze membership at trigger time: a group of millions changes constantly, so a send that chased new members would never finish. Large sends also need approval; in Acing’s example, operations staff approve 1 M recipients, rising to a director for the whole user base.',
        'Decision: template ID plus parameters in every event, and groups expanded in batches when the send starts. Cost: channel services must fetch and render templates (cache them), and a template edited mid-send needs versioning so in-flight events still render as intended.',
      ],
    },
    {
      name: 'Deep dive: settings, unsubscribe and rate limits',
      points: [
        'Settings (Xu): before any send, check notification_setting for the user and channel. Acing’s required category lets a user mute marketing without muting order updates.',
        'Unsubscribe (Acing): every notification carries a link or button that calls the server’s unsubscribe API. Blocking only on the client fails for email, SMS and phone calls and wastes a send per blocked message, though a client-side block is a useful backstop against bugs.',
        'The address group service can take a category and return only members who accept it, so muted users never become events (Acing).',
        'Per-user frequency cap (Xu): limit how many notifications one user receives, because users who feel flooded turn notifications off entirely.',
        'Per-sender limits (Acing): the frontend rate-limits each sender so no sender overwhelms the channel services or the providers. Scheduled and ad hoc sends compete for the same limits, so log every throttled request and alert when throttling is frequent.',
        'Decision: server-side checks of channel, category and the per-user cap before enqueueing, and per-sender limits at the frontend. Cost: a settings read per notification (from cache), and the cap must exempt transactional messages such as receipts and password resets (our assumption).',
      ],
    },
    {
      name: 'Deep dive: priority and scheduled notifications',
      points: [
        'Under soft real time, a password-reset code must not wait behind a marketing blast. Acing gives each priority level (2–5 levels) its own topic per channel: 5 channels × 3 priorities = 15 topics.',
        'Strict priority: consume the highest topic until it is empty, then the next. Simple, but steady urgent traffic starves everything below it.',
        'Weighted: each time a consumer is ready, it picks a topic by weighted random selection, so high priority goes first most of the time and low priority still drains.',
        'Scheduled notifications (Xu’s server-side triggers): a job scheduler, such as a shared Airflow service or a cron-based design (Acing), stores each schedule and, at the due time, submits the notification to the backend like any other sender.',
        'Spread a large scheduled campaign over a window at low priority, so queues and providers see a steady rate instead of a spike (our suggestion).',
        'Decision: per-channel, per-priority topics with weighted consumption, and a job scheduler for timed sends. Cost: more topics and consumer tuning, and the scheduler becomes a dependency that must itself be highly available.',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Stateless notification servers autoscale behind the load balancer; workers scale per channel with queue depth, so the SMS fleet stays small while the push fleet grows.',
        'Providers are the real ceiling: cap the request rate per provider, and give each channel-service host a fixed thread pool, one event per thread, so the load on shared services stays steady (Acing).',
        'Reads per send: user info, device tokens, settings and templates come from the cache (Xu); for a 10 M-recipient campaign, batch the lookups instead of making one per event.',
        'Queue health: if queued events grow monotonically, notifications are not being delivered, so add consumers or rate-limit the senders responsible (Acing). Autoscale up to a cap and alert developers when it triggers.',
        'At 10× (160 M a day, a ~170 K/s burst) the same design holds by adding workers and queue partitions; provider rate limits and per-message cost become the binding limits, and large events must move content into templates and the object store.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Provider outage: only that channel’s queue backs up; its workers back off exponentially and a high-urgency alert fires, while other channels keep flowing.',
        'Worker crash: events it had not acknowledged are redelivered to another worker, and event-ID dedupe stops most double sends.',
        'Notification server crash: servers are stateless, so the load balancer routes around it. A request that failed before the log write returns an error, and the caller retries with the same event ID.',
        'Cache or database outage: without settings we cannot honor opt-outs, so hold events in the queue instead of sending blind; accepted notifications stay safe in the replicated log.',
        'A wrong notification sent to millions (Acing): stop sending to the remaining recipients, cancel those not yet shown on devices, and send a correction to those who already got it.',
        'Outage alerting needs a separate path: this service shares infrastructure with what it monitors, so independent devices that expect its heartbeats must raise the alarm when it fails (Acing 9.14).',
      ],
    },
    {
      name: 'Observability and event tracking',
      points: [
        'Queued notifications per channel and priority (Xu’s key metric): a growing count means workers cannot keep up, so add workers before delivery slips.',
        'Success and failure rates per channel and provider over sliding windows, plus retry and dead-letter volumes and end-to-end delivery latency (Acing).',
        'Event tracking (Xu): sends, deliveries, open rate, click rate, engagement and unsubscribes flow to the analytics service to show how users respond.',
        'Audit for silent loss (Acing): compare the 200 responses we received from each provider with the number of valid notifications that provider counts, and run anomaly detection on rates and sizes per sender and channel.',
        'Senders see each notification’s state (scheduled, in progress, sent, failed with retries) in a UI that reads the log (Acing).',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: stateless notification servers that authenticate, rate-limit, validate and check settings; a notification log so nothing is lost; one queue per channel (and per priority) drained by workers that call APNs, FCM and SMS and email providers; event-ID dedupe; templates, addressee groups and a scheduler as supporting services.',
        'Tradeoffs accepted: at-least-once delivery with rare duplicates, soft real-time delays during bursts and retries, and a cached settings read on every notification.',
        'Next steps from Acing’s list: per-channel rate limits, delivery-time analytics and A/B tests, an approval service for large sends, and designing the email or SMS service itself.',
      ],
    },
  ],
  summary:
    'The system sends push (APNs for iOS, FCM for Android), SMS and email: 10 M, 1 M and 5 M a day, ~185/s on average but bursty, e.g. a push to 10 M devices in 10 minutes is ~17 K/s. Xu replaces one notification server, a single point of failure and bottleneck, with stateless notification servers that authenticate and rate-limit callers, validate input, read user info, device tokens, settings and templates from a cache, persist each notification in a log and enqueue it on one queue per channel; workers drain each queue into its provider, so one provider’s outage stays in its own queue. Delivery is at least once, since exactly once is impossible: the log and bounded retries through a dead-letter queue prevent loss, and dedupe by event ID prevents most duplicates. Templates keep events small, addressee groups expand in batches, users opt out per channel and category through server-side unsubscribe, a per-user cap prevents fatigue, and priority topics keep urgent messages ahead of campaigns.',
};

export const practice = {
  prompt:
    'Design a notification system that sends iOS and Android push notifications, SMS and email: 10 million pushes, 1 million SMS and 5 million emails per day, in soft real time, with user opt-out.',
  stages: [
    {
      q: 'What do you confirm before designing, and what is out of scope?',
      sample:
        'The channels: push through APNs and FCM, SMS and email, on iOS, Android and desktop. Whether it is soft real time, so a short delay under load is fine; what triggers notifications (client apps, services and server-side schedules); that users can opt out; and the volume, 10 million pushes, 1 million SMS and 5 million emails a day. The delivery networks themselves are out of scope because we call third-party providers.',
      keywords: [
        ['push', 'apns', 'fcm'],
        'sms',
        'email',
        ['soft real time', 'real time'],
        ['opt out', 'opt-out', 'settings'],
        ['10 million', 'volume', 'per day'],
      ],
    },
    {
      q: 'Estimate the average rate per channel, a realistic burst and the log storage.',
      sample:
        'Pushes are 10 million ÷ 86,400 s ≈ 116 per second, emails ≈ 58 and SMS ≈ 12, so about 185 per second in total, small for one server. Bursts drive the design: a breaking-news push to 10 million devices in 10 minutes is about 17 K per second, roughly 140 times the average, so queues must buffer it. At about 1 KB per log record, 16 million records a day is 16 GB a day, around 6 TB a year.',
      keywords: [
        ['per second', '/s'],
        ['burst', 'peak', 'spike'],
        ['140', '17 k', '17,000'],
        ['queue', 'buffer'],
        ['gb', 'tb'],
      ],
    },
    {
      q: 'Define the send API and the data the system keeps.',
      sample:
        'POST /v1/notifications takes an event ID, recipients or an addressee group, channels, a category, a template ID with parameters and a priority, and returns 202 with a notification ID. The user table holds email and phone, the device table holds device tokens, several per user, and notification_setting holds opt_in per user, channel and category. A notification log keyed by notification ID tracks status and retries, and templates are cached with user and device data in front of a relational database.',
      keywords: [
        ['post', 'api'],
        ['event id', 'idempotency'],
        ['device token', 'device'],
        ['setting', 'opt in'],
        ['notification log', 'log'],
        'template',
      ],
    },
    {
      q: 'Walk through how a notification travels from a calling service to a phone, and why queues sit in the middle.',
      sample:
        'A service calls the notification servers behind a load balancer; they authenticate and rate-limit the caller, validate the request, read user info, device tokens and settings from the cache or database, write the notification log and put one event per recipient on that channel’s queue. Workers pull from the queue and call APNs, FCM or the SMS or email provider, which delivers it. A single notification server would be a single point of failure and a bottleneck; queues decouple the stages, buffer bursts and keep one provider’s outage in its own channel.',
      keywords: [
        ['notification server', 'server'],
        ['cache', 'database'],
        'queue',
        'worker',
        ['apns', 'fcm', 'provider', 'third party'],
        ['single point of failure', 'spof', 'outage'],
      ],
    },
    {
      q: 'Can you guarantee that each user gets a notification exactly once? How do you avoid losing or duplicating notifications?',
      sample:
        'No: exactly-once delivery is not achievable, because a worker can crash after the provider accepted a message but before recording it, and the retry sends it again. So the system delivers at least once: every notification is persisted in the notification log before it is queued, failed sends are retried a bounded number of times through the queue or a dead-letter queue with backoff, and workers dedupe by event ID before sending. Apps that pull missed notifications also skip IDs they have already displayed.',
      keywords: [
        ['exactly once', 'exactly-once'],
        ['at least once', 'at-least-once'],
        ['notification log', 'persist'],
        ['retry', 'retries'],
        ['event id', 'dedupe'],
        ['dead letter', 'backoff'],
      ],
    },
    {
      q: 'What happens when a provider goes down or a user is being flooded, and where do settings fit in?',
      sample:
        'Each channel has its own queue, so an APNs outage backs up only iOS pushes; workers retry with exponential backoff and a high-urgency alert fires. A recipient who stays unreachable goes through the dead-letter queue and is marked uncontactable after 3 attempts. Settings by channel and category are checked before every send, unsubscribe links are handled on the server, and a per-user rate limit caps how many notifications one person gets so they do not turn them all off.',
      keywords: [
        ['own queue', 'per channel', 'separate queue'],
        ['backoff', 'exponential'],
        'alert',
        ['uncontactable', 'dead letter', 'attempts'],
        ['unsubscribe', 'opt out', 'setting'],
        ['rate limit', 'cap'],
      ],
    },
  ],
  summary:
    'I would put stateless notification servers behind a load balancer that authenticate callers (appKey/appSecret for push), rate-limit them, validate input, check the user’s settings by channel and category, read device tokens and templates from a cache, persist each notification in a log and enqueue one event per recipient on a queue per channel. Workers send to APNs, FCM and the SMS and email providers, so a provider outage stays in its own queue. The load is 16 M a day, ~185/s on average, but a push to 10 M devices can burst to ~17 K/s, which the queues absorb. Delivery is at least once with dedupe by event ID, because exactly once is impossible; failed sends retry with backoff through a dead-letter queue. Templates keep events small, a per-user cap prevents fatigue, priority topics keep urgent messages first, and I would watch queued notifications and per-provider success rates.',
};
