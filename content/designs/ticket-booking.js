/** Design Ticket Booking / Inventory Hold. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'ticket-booking',
  title: 'Design Ticket Booking / Inventory Hold',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['transactions', 'consistency', 'locking', 'idempotency'],
  concepts: [],
  refs: [
    { text: 'DDIA Ch.7: Transactions' },
    { text: 'Acing SDI: Airbnb booking/availability discussions' },
    { text: 'Alex Xu Vol.2: Hotel Reservation System' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Users search available seats/rooms/tickets and then reserve/pay.',
        'The browsing path can be eventually consistent, but the final booking path must prevent double booking.',
      ],
    },
    {
      name: 'Requirements',
      points: [
        'Functional: search availability, hold item, confirm payment, release expired hold, show booking status.',
        'Non-functional: correctness for final booking, low latency search, high availability, idempotent payment/booking requests.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Core tables/entities: InventoryItem, Availability, Hold, Booking, PaymentAttempt.',
        'Add unique constraints so the same seat/room/time slot cannot be confirmed twice.',
      ],
    },
    {
      name: 'Read path',
      points: [
        'Search reads can use cache or denormalized availability views because slight staleness is acceptable.',
        'The UI should treat availability as tentative until the hold/booking succeeds.',
      ],
      diagram: `User Search → Search API → Availability Cache/View → Results
                                       │
                                       └─ Source DB updated asynchronously`,
    },
    {
      name: 'Write path',
      points: [
        'Booking write path should be strongly controlled: create hold with expiry, process payment idempotently, confirm booking in a transaction, then publish async events for email, analytics, and notifications.',
      ],
      diagram: `Reserve API → Transaction / Lock / Constraint
     │
     ├─ Create Hold with TTL
     ├─ Payment Attempt with idempotency key
     ├─ Confirm Booking
     └─ Event Queue → Email / Analytics`,
    },
    {
      name: 'Concurrency control',
      points: [
        'Use row-level lock, optimistic version check, or serializable transaction around the inventory item.',
        'At minimum, enforce a database uniqueness constraint on the final booked resource.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Holds expire automatically.',
        'Payment retries use idempotency keys.',
        'If payment succeeds but booking confirmation fails, reconciliation jobs must detect and repair or refund.',
        'All state transitions should be auditable.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Strict consistency on the booking path may reduce throughput, but it is worth it because double booking is a correctness failure.',
        'Search can be faster and slightly stale because final confirmation validates availability.',
      ],
    },
  ],
  summary:
    'I would split the system into a fast, possibly stale search path and a strongly consistent booking path. The final hold/confirm operation needs locking or transactional constraints, payment idempotency, hold expiry, and reconciliation for failure cases.',
};

export const practice = {
  prompt: 'Design a ticket booking system where two users must not book the same seat.',
  stages: [
    {
      q: 'Which part needs strongest consistency?',
      sample:
        'The final seat hold/booking confirmation path needs strong consistency. Search results can be stale, but confirmation cannot double-book.',
      keywords: ['booking', 'confirmation', 'strong consistency', 'stale search'],
    },
    {
      q: 'How do you prevent double booking?',
      sample:
        'Use a transaction with row lock, optimistic version check, or uniqueness constraint on seat_id/show_id. Only one confirmation can commit.',
      keywords: ['transaction', 'lock', 'version', 'uniqueness constraint'],
    },
    {
      q: 'How should payment retries be handled?',
      sample: 'Use idempotency keys so duplicate client retries or provider callbacks do not create duplicate charges or bookings.',
      keywords: ['idempotency', 'retries', 'duplicate', 'payment'],
    },
    {
      q: 'What async work happens after booking?',
      sample:
        'Send confirmation email, push notification, analytics, and recommendation updates asynchronously through a queue after the booking commits.',
      keywords: ['email', 'notification', 'analytics', 'queue', 'after commit'],
    },
  ],
  summary:
    'The final seat hold/booking confirmation path needs strong consistency. Search results can be stale, but confirmation cannot double-book. Use a transaction with row lock, optimistic version check, or uniqueness constraint on seat_id/show_id. Only one confirmation can commit. Use idempotency keys so duplicate client retries or provider callbacks do not create duplicate charges or bookings. Send confirmation email, push notification, analytics, and recommendation updates asynchronously through a queue after the booking commits.',
};
