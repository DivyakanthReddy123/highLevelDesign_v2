/** Design Chat System. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'chat-system',
  title: 'Design Chat System',
  category: 'web-social',
  difficulty: 'hard',
  tags: ['chat', 'websocket', 'message delivery', 'storage', 'presence'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.1: Chat System' }, { text: 'Acing SDI Ch.14: Text Messaging App' }],
  steps: [
    {
      name: 'Frame the problem',
      points: [
        'A chat system lets users send and receive messages in near real time.',
        'Clarify whether this is 1:1 chat only or also group chat, whether media, read receipts, online presence, push notifications, and message search are in scope.',
      ],
    },
    {
      name: 'Requirements',
      points: [
        'Core requirements: send message, receive message, store message history, load conversations, support offline delivery, and notify users.',
        'Optional: presence, read receipts, typing indicators, media attachments, group chat, search, and end-to-end encryption.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Messages should be durable once accepted.',
        'Delivery should be near real time when users are online.',
        'Ordering should be reasonable within a conversation.',
        'The system should support many concurrent persistent connections.',
      ],
    },
    {
      name: 'API and protocols',
      points: [
        'Use WebSocket for realtime bidirectional communication.',
        'HTTP APIs can load conversation list and history.',
        'Example: POST /conversations, GET /conversations/{id}/messages?cursor=, and WebSocket event send_message.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Conversation(id, type, members), Message(id, conversation_id, sender_id, body/media_ref, created_at, sequence_id, status), UserConnection(user_id, connection_id, server_id), DeliveryState(user_id, conversation_id, last_read_sequence).',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Clients connect to WebSocket connection servers.',
        'A message service validates and persists messages.',
        'A delivery service routes messages to online recipients through their connection server.',
        'Offline recipients receive push notifications and later fetch history.',
      ],
      diagram: `Sender Client
  ↓ WebSocket
Connection Server
  ↓
Message Service → Message DB
  ↓ event
Delivery Service → Recipient Connection Server → Recipient Client
        ↘ offline → Push Notification
History reads → Message DB / Cache`,
    },
    {
      name: 'Sending a message',
      points: [
        'Client sends message with client_message_id for idempotency.',
        'Server authenticates, validates conversation membership, assigns server message ID/sequence, persists the message, acknowledges sender, then emits delivery event.',
      ],
    },
    {
      name: 'Receiving a message',
      points: [
        'Delivery service checks whether recipients are online.',
        'If online, route to the connection server holding the WebSocket.',
        'If offline, store the message already in history and send push notification if enabled.',
      ],
    },
    {
      name: 'Connection management',
      points: [
        'Connection servers maintain WebSocket connections and heartbeat.',
        'A presence/connection registry maps user_id to active connection server(s).',
        'This registry can be stored in Redis or a similar fast ephemeral store with TTL.',
      ],
    },
    {
      name: 'Message ordering',
      points: [
        'For 1:1 or small group chat, assign monotonically increasing sequence numbers per conversation.',
        'This gives clients a stable order and allows reconnect from last received sequence.',
      ],
      diagram: `Conversation ID
  ↓
Sequence generator per conversation
  ↓
Message 101, 102, 103...
  ↓
Client reconnects with last_seen=101
  ↓
Server returns 102, 103...`,
    },
    {
      name: 'Group chat scaling',
      points: [
        'For small groups, fan out message delivery to all members.',
        'For very large groups/channels, avoid pushing to every member synchronously; store message once and let clients pull, or use topic-based pub/sub.',
      ],
    },
    {
      name: 'Offline and reconnect',
      points: [
        'When a client reconnects, it sends last_seen_sequence per conversation.',
        'Server returns missed messages.',
        'This is more reliable than assuming push notifications delivered everything.',
      ],
    },
    {
      name: 'Media messages',
      points: [
        'Do not send large media through the message service.',
        'Client uploads media to object storage using a signed URL, then sends a chat message containing media metadata/reference.',
      ],
    },
    {
      name: 'Reliability',
      points: [
        'Persist before acknowledging sender if durability is required.',
        'Use idempotency keys to handle client retries.',
        'Delivery events can be retried because message storage is the source of truth.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Monitor active connections, message send latency, delivery latency, dropped WebSockets, reconnect rate, queue lag, push notification failures, and DB write latency.',
      ],
    },
    {
      name: 'Common mistakes',
      points: [
        'Common mistakes: storing only in memory, acknowledging before durable write, ignoring reconnect/missed messages, sending media through WebSocket, and not distinguishing delivery from read receipts.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would use WebSocket connection servers for realtime communication and a message service for validation and durable storage.',
        'Sending a message validates membership, assigns ID/sequence, stores it, then emits a delivery event.',
        'Online users receive it through their connection server; offline users get push and later fetch missed messages from storage.',
        'Reconnect uses last seen sequence.',
        'Media goes through object storage, and reliability depends on idempotent sends, durable storage before ack, and retryable delivery events.',
      ],
    },
  ],
  summary:
    'Chat design is about persistent connections, durable message storage, delivery routing, offline recovery, ordering, and WebSocket scaling.',
};

export const practice = {
  prompt: 'Design a WhatsApp-like chat system.',
  stages: [
    {
      q: 'What transport would you use for online messaging?',
      sample: 'WebSocket for persistent bidirectional communication with active clients.',
      keywords: ['WebSocket', 'persistent', 'bidirectional'],
    },
    {
      q: 'What must be stored durably?',
      sample: 'Messages, conversation metadata, participants, delivery/read receipts depending on scope.',
      keywords: ['messages', 'conversation', 'receipts'],
    },
    {
      q: 'How do you handle offline users?',
      sample: 'Persist messages first; deliver when the user reconnects and optionally send push notifications.',
      keywords: ['persist', 'reconnect', 'push notification'],
    },
    {
      q: 'What ordering guarantee is reasonable?',
      sample: 'Ordering within a conversation using sequence numbers; global ordering is unnecessary and expensive.',
      keywords: ['conversation ordering', 'sequence number'],
    },
  ],
  summary:
    'WebSocket for persistent bidirectional communication with active clients. Messages, conversation metadata, participants, delivery/read receipts depending on scope. Persist messages first; deliver when the user reconnects and optionally send push notifications. Ordering within a conversation using sequence numbers; global ordering is unnecessary and expensive.',
};
