/** Design a chat system for one-on-one and small group chat (Xu Vol. 1 ch. 12, Acing ch. 14). */
export const guided = {
  id: 'chat-system',
  title: 'Design a Chat System',
  category: 'web-social',
  difficulty: 'hard',
  tags: ['WebSocket', 'presence', 'key-value store', 'message IDs', 'group chat'],
  concepts: [
    'back-of-envelope',
    'realtime-delivery',
    'stateless-services',
    'service-discovery',
    'sql-vs-nosql',
    'data-modeling',
    'unique-id-generation',
    'fanout',
    'queue-pubsub-log',
    'idempotent-consumers',
  ],
  refs: [
    { src: 'xu1', ch: 12 },
    { src: 'xu1', ch: 7 },
    { src: 'acing', ch: 14, sec: '14.5' },
    { src: 'acing', ch: 14, sec: '14.7' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Chat types (Xu’s scope): one-on-one chat with low delivery latency and small group chat of at most 100 members, on mobile and web.',
        'Features: online presence, one account logged in on several devices at once, and push notifications for users who are offline.',
        'Content: text only, each message under 100,000 characters; chat history is kept forever.',
        'Scale: 50 M daily active users.',
        'Out of scope for now: attachments, voice and video, large community channels (Discord-style), and end-to-end encryption, which Xu defers. Acing’s design builds encryption in (the sender’s app encrypts with the recipient’s public key, which the connection service stores) and adds delivery and read receipts.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Low latency: a one-on-one message should appear almost instantly; Acing sets a 10 s p99 delivery time for its messaging app as an upper bound.',
        'No lost messages and no visible duplicates: history is kept forever, so every message is stored before it is delivered; retries can still deliver a message twice, so devices drop any message ID they already hold (Acing).',
        'Order within a conversation: messages in one chat or group must display in a consistent order; global order across chats is not needed.',
        'Durability: history is kept forever and must survive any server loss.',
        'Availability: Acing targets four 9s; a chat server crash should cost users a reconnect, not their messages.',
        'Privacy: message bodies are private, and logs and monitoring must not expose them (Acing).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Messages (assume 40 sent per DAU per day): 50 M × 40 = 2 B a day ÷ 86,400 s ≈ 23 K/s, ~46 K/s at an assumed 2× peak. For scale, Xu cites Messenger and WhatsApp together at 60 B messages a day.',
        'Reads: about one read per write for one-on-one apps (Xu), so reads also run at ~23 K/s.',
        'Storage (assume ~100 B per message with IDs and timestamps): 2 B × 100 B = 200 GB a day ≈ 73 TB a year, kept forever, before replication. The 100,000-character cap allows a single message of up to ~400 KB at 4 bytes per UTF-8 character, so the cap bounds the worst case, not the average.',
        'Connections (Xu): at 1 M concurrent users and roughly 10 KB of server memory per connection, all connections fit in ~10 GB, which one machine could hold in theory.',
        'Presence: 1 M online clients sending a heartbeat every 5 s is 200 K heartbeats/s, about 9× the message rate.',
      ],
    },
    {
      name: 'Client–server protocol',
      points: [
        'Sending is easy: the client initiates, so plain HTTP works, and keep-alive avoids repeated TCP handshakes. Facebook first sent messages over HTTP.',
        'Receiving is the problem, because HTTP cannot start from the server. Polling asks every few seconds and is usually told “nothing new”, wasting server resources.',
        'Long polling holds each request open until a message arrives or a timeout passes, then reconnects. Drawbacks: with stateless servers behind round-robin load balancing, the server holding the receiver’s poll may not be the one that got the message; the server cannot tell when a client has disconnected; quiet users still reconnect after every timeout.',
        'WebSocket starts as an HTTP connection and is upgraded by a handshake into a persistent, bidirectional connection on port 80 or 443, so it usually passes firewalls, and the server can push at any time.',
        'Decision: WebSocket for both sending and receiving, which keeps one code path, and ordinary HTTP for signup, login and profiles. Cost: chat servers become stateful, so connection management, load balancing and failover get harder.',
      ],
    },
    {
      name: 'API',
      points: [
        'HTTP via API servers: POST /v1/login returns an auth token and the chat server to connect to (chosen by service discovery); signup, profile, friends and group membership (POST /v1/groups, POST /v1/groups/{id}/members) are request/response calls.',
        'WebSocket, client → server: send { clientMsgId, channelId or toUserId, content } → ack { clientMsgId, messageId }; heartbeat {} every 5 s.',
        'WebSocket, server → client: message { messageId, channelId, fromUserId, content, createdAt } and presence { userId, online, lastActiveAt } for friends the user follows.',
        'Sync: GET /v1/messages?channelId=&afterMessageId=&limit= lets a device catch up from its cur_max_message_id after being offline (Xu); Acing’s message service answers the same “newer than my latest” query.',
        'Contacts and blocking (Acing’s connection service): GET /connection/user/{userId} lists contacts and blocked users, and PUT /connection/user/{userId}/recipient/{recipientId}/block/{block} blocks or unblocks a sender.',
      ],
    },
    {
      name: 'Data model and storage',
      points: [
        'Generic data (user profiles, settings, friend lists) is relational: keep it in relational databases with replication and sharding (Xu).',
        'message, for one-on-one chat (Xu): message_id is the primary key and decides order; message_from, message_to, content, created_at. created_at cannot order messages, because two can be created at the same instant.',
        'group_message (Xu): composite primary key (channel_id, message_id), plus user_id, content and created_at. channel_id is the partition key because every group query stays inside one channel.',
        'Our simplification (beyond Xu): treat a one-on-one chat as a two-member channel whose ID is derived from the pair of user IDs, so both tables share one key scheme and loading a conversation is a single-partition range scan.',
        'Chat history goes to a key-value store, for Xu’s reasons: the volume is enormous, only recent chats are read often, search, mentions and jump-to-message still need random access, and reads roughly equal writes for one-on-one chat.',
        'Why not relational: key-value stores scale horizontally with very low latency, while relational indexes over a long tail of old messages make random access expensive. Facebook Messenger runs on HBase and Discord on Cassandra (Xu); Acing also picks Cassandra for its write-heavy message log.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Three kinds of services (Xu): stateless services behind a load balancer (login, signup, profile, routed by path), the stateful chat service, and third-party integration, of which push notification matters most.',
        'Chat servers hold WebSocket connections and relay messages; presence servers track online status; API servers handle everything else; notification servers push to offline users; a key-value store keeps chat history. An ID generator and a message sync queue sit on the send path.',
        'Service discovery (ZooKeeper) tells each client which chat server to connect to, based on location and load.',
        'One server could hold every connection in theory (1 M × 10 KB = 10 GB), but it would be a single point of failure; start there only as a stepping stone (Xu).',
        'Acing splits the same work into a sender service (accept, then fan out through Kafka), a message service (the log of sent and undelivered messages) and a connection service (contacts, blocked users, public keys).',
      ],
      diagram: `Client ─HTTP: login, profile─► LB ─► API servers ─► Service discovery
  │                                                 (picks a chat server)
  │ WebSocket: send, receive, heartbeat
  ├─────────────────────► Chat servers ─► ID generator
  │                             │ message
  │                             ▼
  │                     Message sync queue ─► KV store (chat history)
  │                             │
  │             online ┌────────┴─────────┐ offline
  │                    ▼                  ▼
  │        recipient’s chat server   Notification servers ─► APNs / FCM
  │
  └─ heartbeat ─► Presence servers ─► KV store (status) + pub/sub to friends`,
    },
    {
      name: 'Deep dive: service discovery and stateful chat servers',
      points: [
        'Service discovery recommends the best chat server for each client by criteria such as location and capacity; ZooKeeper registers every available chat server (Xu).',
        'Login flow: the load balancer sends the login to API servers; after authentication, service discovery picks a chat server (say server 2) and returns its address, and the client opens a WebSocket to server 2.',
        'The chat service is the only stateful part: a client stays on its chat server while that server is up, so service discovery must steer new clients away from loaded servers.',
        'Delivery needs to know which chat server holds the recipient’s connection: Acing’s host assigner service keeps a device ID → host mapping in ZooKeeper and uses per-host traffic data to spread heavy and light users and avoid hot hosts.',
        'Size by throughput as well as connections: Acing notes that one host can hold millions of connections but cannot process messages for all of them at once.',
        'Decision: ZooKeeper-based service discovery assigns chat servers at login, and a host mapping routes messages between them. Cost: a lookup on the delivery path, rebalancing that requires dropping connections, and a reconnect storm whenever a chat server dies.',
      ],
    },
    {
      name: 'Deep dive: message IDs and ordering',
      points: [
        'Requirements (Xu): message IDs must be unique and sortable by time, so a newer message always has a higher ID.',
        'Option 1: auto_increment in MySQL. Simple, but key-value stores usually do not offer it.',
        'Option 2: a global 64-bit Snowflake-style generator (Xu ch. 7). Unique and roughly time-ordered across the whole system, but order across machines is only approximate, and it is one more dependency for every chat server.',
        'Option 3: a local sequence per channel. IDs only need to be unique and ordered within one one-on-one or group channel, because that is the only order users see, and this is easier to build than a global generator.',
        'Acing’s angle: route all messages for one receiver to the same Kafka partition with consistent hashing so they are consumed in order, and let clients check order and drop duplicates.',
        'Decision: per-channel sequence numbers, for example from an atomic counter per channel (beyond Xu). Cost: one busy channel serializes on its counter, and IDs say nothing about order across channels.',
      ],
    },
    {
      name: 'Deep dive: one-on-one delivery and multi-device sync',
      points: [
        'Xu’s flow: (1) user A sends a message to chat server 1; (2) the server gets a message ID from the ID generator; (3) it sends the message to the message sync queue; (4) the message is stored in the key-value store.',
        '(5a) If user B is online, the message goes to chat server 2, where B is connected, and (6) chat server 2 forwards it over B’s WebSocket. (5b) If B is offline, the push notification servers send a push instead.',
        'Because the message is stored before it is forwarded, a failed delivery loses nothing: Acing’s sender service simply drops it, and the device fetches the message from the message log when it comes back.',
        'Multi-device sync (Xu): each device keeps cur_max_message_id, the latest message ID it has seen. New messages are those addressed to the logged-in user with a higher ID, so a phone and a laptop each catch up independently from the key-value store.',
        'Retries and reconnects create duplicates, so clients drop any message ID they already show (Acing), and the sender’s clientMsgId lets the server recognize a resend after a lost ack (beyond the books).',
        'Decision: persist first, then deliver over WebSocket or push, and let each device pull from its own cursor. Cost: a storage write on the critical path of every message, and a dependency on push providers for offline users.',
      ],
    },
    {
      name: 'Deep dive: small group chat',
      points: [
        'Xu’s flow: when user A posts in a group with B and C, the message is copied into B’s and C’s message sync queues. Each queue is a recipient’s inbox, holding messages from every sender and group.',
        'Why it works for small groups: each client checks only its own inbox, which keeps sync simple, and with at most 100 members a copy per member is cheap. WeChat uses the same approach and caps groups at 500 members.',
        'Why it fails for large groups: a copy per member multiplies writes and storage by the group size, which Xu calls unacceptable for groups with many users.',
        'Write cost (assumption): if a tenth of the ~23 K messages/s go to groups averaging 20 members, inbox copies add ~44 K writes/s, about double the base message rate.',
        'Large groups instead store each message once in group_message under its channel_id, and members read the channel from their last-read message ID: fan-out on read, as in news feeds (beyond Xu).',
        'Decision: inbox fan-out for groups up to the 100-member cap. Cost: writes grow with group size, so the cap is a real product limit, and lifting it means switching large groups to per-channel reads.',
      ],
      diagram: `User A ─send to group {A, B, C}─► Chat server
                                      │ one copy per other member
                                      ├─► B’s inbox (sync queue) ─► B
                                      └─► C’s inbox (sync queue) ─► C
B’s inbox also collects messages from A, from D, from group G, …`,
    },
    {
      name: 'Deep dive: online presence',
      points: [
        'Presence servers manage online status over the WebSocket. At login, the user’s status and last_active_at go into the key-value store; at logout, the status becomes offline (Xu).',
        'Dropped connections are noisy: marking a user offline on every disconnect makes the green dot flicker, for example while a train passes through a tunnel.',
        'Heartbeats: an online client sends one every 5 s, and the user turns offline only after no heartbeat arrives for x seconds (Xu’s example uses 30 s).',
        'Status fan-out: presence servers use publish-subscribe with one channel per friend pair. When A’s status changes, it is published to channels A-B, A-C and A-D, which B, C and D subscribe to over their WebSockets.',
        'Limit: this suits small groups (WeChat’s cap is 500), but in a 100,000-member group each status change would create 100,000 events. There, fetch presence only when a user opens the group or refreshes the friend list.',
        'Decision: heartbeats with a timeout, pub/sub per friend pair, and on-demand presence for large groups. Cost: presence lags reality by up to the timeout, and heartbeats are steady background load (~200 K/s at 1 M online users).',
      ],
    },
    {
      name: 'Scaling and bottlenecks',
      points: [
        'Chat servers scale with concurrent connections: add servers and let service discovery steer new logins to the least-loaded ones, since existing connections stay where they are.',
        'Presence is a hidden hot path: 200 K heartbeats/s is about 9× the message rate, so keep heartbeat state in memory on presence servers and write status to storage only when it changes (our suggestion).',
        'History: partition by channel_id so each conversation’s messages sit together in message_id order; a very active channel becomes a hot partition, which the 100-member cap keeps bounded.',
        'Heavy content apart: Acing keeps messages small for fast delivery and sends files through a separate service with its own cluster, so a photo upload never slows text; Xu lists media (compression, cloud storage, thumbnails) as an extension.',
        'At 10× (500 M DAU, ~10 M concurrent): ~100 GB of connection memory across many chat servers, ~2 M heartbeats/s and ~230 K messages/s. Presence and group fan-out give out before raw message storage does.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Chat server crash: its clients, possibly hundreds of thousands, lose their WebSockets; they reconnect, service discovery gives them a new chat server, and each device resyncs from its cur_max_message_id (Xu).',
        'Reconnect storms: clients retry with exponential backoff and jitter (beyond the books), and Acing keeps standby hosts that take over a failed host’s clients within seconds.',
        'Lost ack: retry and queueing resend the message (Xu); the client resends with the same clientMsgId, and the server and the recipient dedupe by ID.',
        'Partial delivery: if a host dies after delivering a message to some recipients but not others, Acing either checkpoints each delivery in Redis and skips those on retry, or resends to everyone and relies on clients to dedupe.',
        'Key-value store slow or down: chat servers stop acknowledging new messages rather than acknowledge what was not stored, and clients keep them queued for resend.',
        'Push provider down: offline users miss the alert but still receive every message at their next sync.',
      ],
    },
    {
      name: 'Observability, privacy and abuse',
      points: [
        'Delivery latency from send to recipient ack (p99), plus ack failures and resends per chat server.',
        'Connections per chat server and the reconnect rate; a spike in reconnects means a server or network problem.',
        'Presence health: heartbeat rate, users flipping between online and offline, and pub/sub event volume.',
        'Undelivered backlog: messages stored but not yet delivered, and the storage they use (Acing monitors this to size the cluster).',
        'Privacy (Acing): never log message contents or their fields (sender, receiver, body); log send and error events with only the details needed.',
        'Abuse (Acing): alert on clients sending at unusual rates, because programmatic sending is not allowed; rate-limit them at the API gateway and block them while investigating. Enforce user blocking at every layer: the sender’s app, the server and the recipient’s app.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: WebSocket for messaging and HTTP for the rest; stateless API servers and stateful chat servers assigned through ZooKeeper; history in a key-value store keyed by (channel_id, message_id); per-channel sequence IDs; persist, then deliver or push; a cursor per device; inbox fan-out for groups up to 100; heartbeat-based presence with pub/sub per friend pair.',
        'Tradeoffs accepted: stateful servers that complicate scaling and failover, group write amplification bounded by the member cap, presence that lags by up to the timeout, and duplicates handled by dedupe on clients.',
        'Next steps (Xu’s list): media files, end-to-end encryption, caching messages on the client, geographically distributed caches for faster loads (Slack’s approach) and richer error handling.',
      ],
    },
  ],
  summary:
    'A chat app for 50 M DAU with one-on-one chat, groups of up to 100, presence and multiple devices uses WebSocket for sending and receiving and HTTP for login and profiles. Stateless API servers authenticate users, and service discovery (ZooKeeper) assigns each client a stateful chat server. A message gets a per-channel, time-sortable ID, goes through a message sync queue into a key-value store (HBase or Cassandra: huge volume, recent reads, read:write ≈ 1:1), keyed by (channel_id, message_id), and is then forwarded to the recipient’s chat server, or pushed through APNs or FCM if the recipient is offline. Each device keeps cur_max_message_id and pulls anything newer, small groups copy each message into every member’s inbox, and presence uses 5 s heartbeats with a 30 s timeout plus pub/sub per friend pair. At ~23 K messages/s, ~200 GB a day and 200 K heartbeats/s, the hard parts are stateful connections, reconnects after a chat server dies (clients resync from their cursor) and dedupe after retries.',
};

export const practice = {
  prompt:
    'Design a chat app like Facebook Messenger for 50 million daily active users on mobile and web: one-on-one chat, groups of up to 100 people, online presence, several devices per account, text messages under 100,000 characters, and history kept forever.',
  stages: [
    {
      q: 'What do you clarify before designing the chat system?',
      sample:
        'One-on-one or group chat (both, with groups of at most 100), mobile or web (both), and the scale, 50 million DAU. The features: online presence, one account on multiple devices at once and push notifications. The limits: text only, under 100,000 characters per message, and history kept forever. End-to-end encryption is not required for now.',
      keywords: [
        ['one-on-one', '1 on 1'],
        ['group', '100'],
        ['50 million', 'dau'],
        ['presence', 'online'],
        ['multiple devices', 'devices'],
        ['forever', 'history'],
      ],
    },
    {
      q: 'Estimate the message rate, storage, connection memory and presence traffic.',
      sample:
        'Assuming 40 messages per DAU, 50 million users send 2 billion messages a day, about 23 K per second, with roughly as many reads because the read-to-write ratio is about 1:1. At about 100 bytes each that is 200 GB a day, about 73 TB a year, kept forever. Xu’s 1 million concurrent connections at 10 KB each need about 10 GB of memory, and a heartbeat every 5 seconds from each is 200 K events per second, more than the messages themselves.',
      keywords: [
        ['per second', '/s'],
        ['tb', 'gb'],
        ['10 kb', 'memory'],
        ['heartbeat', 'presence'],
        ['concurrent', 'connections'],
      ],
    },
    {
      q: 'Which protocol and APIs do clients use, and how do you store messages?',
      sample:
        'WebSocket carries sending, receiving and heartbeats; HTTP handles login, signup and profiles. Messages go into a key-value store such as HBase or Cassandra: the group table has the primary key (channel_id, message_id) with channel_id as the partition key, and the one-on-one table is keyed by message_id. Profiles, settings and friend lists stay in a relational database. A device catches up with a sync call that returns messages after its cur_max_message_id.',
      keywords: [
        'websocket',
        ['key value', 'cassandra', 'hbase'],
        ['channel_id', 'partition key'],
        ['message_id', 'message id'],
        ['relational', 'sql'],
        ['cur_max_message_id', 'sync'],
      ],
    },
    {
      q: 'Walk through what happens when user A sends a message to user B, both when B is online and when B is offline.',
      sample:
        'A’s client sends the message over its WebSocket to chat server 1, which gets a message ID from the ID generator and puts the message on the message sync queue, and it is stored in the key-value store. If B is online, the message is forwarded to chat server 2, which holds B’s WebSocket, and pushed to B; if B is offline, the notification servers send a push notification. B’s other devices catch up by asking for messages newer than their cur_max_message_id.',
      keywords: [
        'chat server',
        ['id generator', 'message id'],
        ['sync queue', 'queue'],
        ['key value', 'stored'],
        ['push notification', 'notification'],
        ['offline', 'online'],
      ],
    },
    {
      q: 'How do group messages and online presence work, and where do they stop scaling?',
      sample:
        'In a small group, each message is copied into every member’s message sync queue, their inbox, so each client only reads its own inbox; with at most 100 members the copies are cheap, and WeChat does the same with a 500 cap. Presence uses a heartbeat every 5 seconds and marks a user offline only after about 30 seconds of silence, publishing changes through one pub/sub channel per friend pair. Both break for large groups: a copy per member, and 100,000 presence events per status change, so large groups need per-channel reads and presence fetched on demand.',
      keywords: [
        ['inbox', 'sync queue', 'copy'],
        ['100', 'small group'],
        'heartbeat',
        ['pub/sub', 'publish', 'subscribe'],
        ['large group', 'large groups'],
        ['on demand', 'fetch'],
      ],
    },
    {
      q: 'What happens when a chat server crashes or a message gets no acknowledgment?',
      sample:
        'The chat server’s clients lose their WebSockets, reconnect with backoff, get a new chat server from service discovery and resync from their cur_max_message_id, so no stored message is lost. A sender that gets no ack resends with the same client message ID, and servers and clients dedupe by ID. Messages are stored before delivery, so a failed delivery is simply picked up at the next sync, and offline users get a push notification.',
      keywords: [
        'reconnect',
        ['service discovery', 'zookeeper'],
        ['resync', 'cur_max_message_id', 'sync'],
        ['resend', 'retry'],
        ['dedupe', 'duplicate'],
        ['stored', 'persist'],
      ],
    },
  ],
  summary:
    'I would use WebSocket for real-time messaging and HTTP for everything else. Stateless API servers handle login and profiles, and service discovery (ZooKeeper) assigns each client a stateful chat server. Each message gets a per-channel, time-sortable ID, passes through a message sync queue and is stored in a key-value store keyed by (channel_id, message_id), because the volume is huge, recent messages dominate reads and reads equal writes; then it is forwarded to the recipient’s chat server, or pushed if the recipient is offline. Devices sync from their own cur_max_message_id, small groups copy messages into each member’s inbox, and presence uses heartbeats with a timeout plus pub/sub per friend pair. At ~23 K messages/s and 200 K heartbeats/s, I would watch delivery latency, reconnect rates and the undelivered backlog.',
};
