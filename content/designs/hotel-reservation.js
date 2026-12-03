/** Design Hotel Reservation System. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'hotel-reservation',
  title: 'Design Hotel Reservation System',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['booking', 'inventory', 'payments', 'concurrency', 'holds'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.2: Hotel Reservation' }, { text: 'Acing SDI Ch.15: Airbnb' }, { text: 'DDIA Ch.7: Transactions' }],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design hotel search and booking.',
        'Clarify whether this includes hotel onboarding, room inventory, pricing, payment, cancellation, reviews, and partner integrations.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Search hotels by city/date/guests, view room availability and price, create booking hold, pay, confirm reservation, cancel booking, and notify user/hotel.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Prevent overselling, keep search low latency, tolerate payment/provider failures, support high read traffic, and maintain auditability for bookings and payments.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Hotel, RoomType, Inventory(date, room_type_id, available_count, version), Hold(id, inventory_key, qty, expires_at), Booking(id, user_id, status), Payment(id, status).',
      ],
    },
    {
      name: 'Search flow',
      points: [
        'Search service reads hotel metadata and availability index/cache by location/date.',
        'It returns candidate hotels and room types.',
        'Exact availability is verified during hold creation.',
      ],
    },
    {
      name: 'Booking flow',
      points: [
        'Create short-lived hold transactionally by decrementing available_count or inserting hold against inventory with version check.',
        'User pays within hold TTL.',
        'On payment success, confirm booking.',
        'On timeout/failure, release hold.',
      ],
    },
    {
      name: 'Concurrency control',
      points: [
        'Use optimistic versioning or row locks on inventory per room_type/date.',
        'Idempotency keys prevent duplicate booking or payment attempts.',
      ],
    },
    {
      name: 'Async workflow',
      points: [
        'Use workflow state machine: HOLD_CREATED → PAYMENT_PENDING → CONFIRMED or CANCELED/EXPIRED.',
        'Expiry worker releases abandoned holds.',
        'Outbox emits booking events.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'If payment succeeds but confirmation event fails, reconciliation checks payment provider records and booking state.',
        'If hold expires during payment, refund or void payment.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Checking exact DB availability on every search is accurate but slow.',
        'Cached availability is fast but can be slightly stale; final hold transaction must be authoritative.',
      ],
    },
    {
      name: '60-second summary',
      points: [
        'I would separate search from booking correctness.',
        'Search uses cached/indexed availability for speed, but booking creates a short-lived transactional hold on inventory using locks or version checks.',
        'Payment and confirmation run through a state machine with idempotency, hold expiry, outbox events, and reconciliation to avoid overselling or lost confirmations.',
      ],
    },
  ],
  summary:
    'Hotel reservation is a correctness-heavy booking system. The key points are cached search, authoritative hold creation, payment workflow, expiry, idempotency, and reconciliation.',
};

export const practice = {
  prompt: 'Design a hotel reservation system that supports search, room holds, payment, and booking confirmation.',
  stages: [
    {
      q: 'What should you clarify?',
      sample:
        'Clarify search scope, room types, date ranges, inventory source, payment flow, cancellation, overbooking tolerance, and whether partner integrations are in scope.',
      keywords: ['search', 'room types', 'inventory', 'payment', 'cancellation'],
    },
    {
      q: 'How do you prevent double booking?',
      sample:
        'Use authoritative inventory rows per room type/date, short-lived holds, transactional decrement or optimistic version checks, idempotency keys, and hold expiry.',
      keywords: ['inventory', 'holds', 'transactional', 'version', 'idempotency'],
    },
    {
      q: 'How does the booking workflow proceed?',
      sample:
        'Search can use cached availability, but checkout creates a hold. Payment then confirms booking, or failure/timeout releases the hold.',
      keywords: ['cached availability', 'hold', 'payment', 'confirm', 'release'],
    },
    {
      q: 'What failure cases matter?',
      sample:
        'Payment success but confirmation failure, hold expiry during payment, duplicate client retries, abandoned holds, and stale search availability.',
      keywords: ['payment success', 'confirmation failure', 'expiry', 'duplicate', 'stale'],
    },
  ],
  summary:
    'Clarify search scope, room types, date ranges, inventory source, payment flow, cancellation, overbooking tolerance, and whether partner integrations are in scope. Use authoritative inventory rows per room type/date, short-lived holds, transactional decrement or optimistic version checks, idempotency keys, and hold expiry. Search can use cached availability, but checkout creates a hold. Payment then confirms booking, or failure/timeout releases the hold. Payment success but confirmation failure, hold expiry during payment, duplicate client retries, abandoned holds, and stale search availability.',
};
