/** Design a hotel reservation system with inventory holds (Xu Vol. 2 ch. 7, Acing ch. 15, DDIA ch. 7). */
export const guided = {
  id: 'hotel-reservation',
  title: 'Design a Hotel Reservation System',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['room-type inventory', 'optimistic locking', 'idempotency key', 'overbooking', 'inventory holds'],
  concepts: [
    'back-of-envelope',
    'data-modeling',
    'acid-transactions',
    'write-skew-lost-updates',
    'concurrency-control',
    'idempotency',
    'sharding',
    'change-data-capture',
    'monolith-vs-microservices',
    'saga-pattern',
    'isolation-levels',
    'api-paradigms',
  ],
  refs: [
    { src: 'xu2', ch: 7 },
    { src: 'acing', ch: 15, sec: '15.2' },
    { src: 'acing', ch: 15, sec: '15.8' },
    { src: 'ddia', ch: 7, sec: 'Write Skew and Phantoms' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Who and how big (Xu’s scope): the website and app of a hotel chain such as Marriott, with 5,000 hotels and 1 million rooms in total.',
        'Features: a hotel page, a room-type detail page, reserving a room, an admin panel where hotel staff add, update and remove hotel and room data, and support for overbooking.',
        'Guests reserve a room type (standard, king, two queens) for a date range, not a room number; the hotel assigns the number at check-in. Airbnb differs: there the guest books one specific listing (Acing).',
        'Money and changes: guests pay in full when they book and may cancel; the hotel sells up to 10% more rooms than it has, expecting cancellations; the nightly price can differ every day, because it follows how full the hotel is expected to be.',
        'Holds: a guest needs minutes to enter details and pay, so we must decide how long one guest may hold a room and what happens when the hold runs out (Acing 15.2.5). The same core serves flight and movie-ticket booking, which Xu and Acing both list as variants.',
        'Out of scope: room search, which Xu calls important but not technically hard, plus reviews and the payment internals, which the payment-system design covers.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'High concurrency: in peak season or during a big event, many guests try to book the same room type in the same popular hotel at once (Xu).',
        'Moderate latency: a reservation may take a few seconds to process (Xu); Acing accepts a p99 of a few seconds for Airbnb bookings.',
        'Correctness over speed: no double bookings beyond the 10% overbooking allowance, so availability needs strong consistency, while descriptions and photos can be eventually consistent (Acing).',
        'Availability: a lost booking is lost revenue, yet Acing points out that preventing double bookings means accepting some lost bookings (section 15.2.5).',
        'Read-heavy: visitors outnumber bookers by orders of magnitude (Xu), so pages and availability reads can be cached while the booking write stays transactional.',
        'Security: guests are authenticated and their data is private (Acing); staff-only APIs sit behind a VPN (Xu).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Reservations: 1 M rooms × 70% occupancy (Xu’s assumption) = 700,000 rooms taken each night. With an average stay of 3 nights, a third of them turn over each day: 700,000 ÷ 3 ≈ 233,000 new reservations a day, which Xu rounds up to 240,000.',
        'Write rate: 233,000 ÷ 86,400 s ≈ 2.7 reservations/s. Xu divides 240,000 by 10^5 s (2.4) and calls it ~3 TPS. Either way the write load is tiny, so the risk is contention on single rows, not throughput.',
        'Page funnel (Xu): assume 10% of users move on at each step and nothing is prefetched. Working back from 3 reservations/s gives 30 QPS on the booking page and 300 QPS on the hotel and room detail page.',
        'Inventory rows: 5,000 hotels × 20 room types (Xu’s assumption) × 2 years × 365 days = 73 M rows. At ~40 bytes a row (five 8-byte columns, Acing’s sizing rule) that is ~3 GB: one database holds it, and replicas in other zones add availability (Xu).',
        'Reservation rows: 240,000 a day × 365 ≈ 88 M a year; at an assumed 200 bytes each, ~18 GB a year, so history can be archived rather than sharded.',
        'Holds in flight (Little’s law, our arithmetic): a 5-minute hold taken at submit means at most 3/s × 300 s ≈ 900 rooms held at any moment; taken at the detail page, as Acing does for Airbnb, it would be 300/s × 300 s ≈ 90,000.',
      ],
    },
    {
      name: 'API',
      points: [
        'Hotel APIs (Xu): GET /v1/hotels/{id} returns a hotel’s details; POST /v1/hotels, PUT /v1/hotels/{id} and DELETE /v1/hotels/{id} are for hotel staff only.',
        'Room APIs (Xu): GET /v1/hotels/{id}/rooms/{id} returns a room; POST /v1/hotels/{id}/rooms, PUT and DELETE are staff-only.',
        'Reservation APIs (Xu): GET /v1/reservations lists the logged-in guest’s reservations, GET /v1/reservations/{id} shows one, POST /v1/reservations makes one and DELETE /v1/reservations/{id} cancels it.',
        'POST /v1/reservations { startDate, endDate, hotelID, roomTypeID, reservationID }: roomTypeID rather than a roomID, because guests book types. The reservationID is issued when the guest reviews the order, and it doubles as the idempotency key.',
        'Responses (our addition): 201 { reservationID, status: pending, totalPrice, holdExpiresAt }; a resubmitted reservationID returns that same reservation; a full night returns 409 Conflict, as Acing’s booking service does for a listing that is no longer available.',
        'Availability for the detail page: GET /v1/hotels/{id}/room-types?startDate=&endDate= returns room types with free inventory and nightly rates. Xu lists this query (find available room types for a date range) but no endpoint; the path is ours.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Why relational (Xu): the workload is read-heavy with infrequent writes, ACID transactions rule out double charges and double reservations without application tricks, and hotels, rooms and room types have a clear, stable structure.',
        'Hotel service: hotel (hotel_id PK, name, address, location) and room (room_id PK, room_type_id, floor, number, hotel_id, name, is_available). Guest service: guest (guest_id PK, first_name, last_name, email).',
        'Rate service: room_type_rate holds the price of each room type for each future date. Xu’s figure keys it by (hotel_id, date) alone, but a price per type needs (hotel_id, room_type_id, date).',
        'reservation (reservation_id PK, hotel_id, room_type_id, start_date, end_date, status, guest_id). Status runs pending → paid, canceled or rejected, and paid → refunded (Xu). We add expires_at for holds and the quoted total, so a later rate change cannot alter the price the guest agreed to.',
        'room_type_inventory, primary key (hotel_id, room_type_id, date): total_inventory is the rooms of that type minus any taken off for maintenance, and total_reserved is the rooms booked for that night. One row per night keeps date-range checks simple; rows exist 2 years ahead, and a daily job adds the next date (Xu).',
        'reservation and room_type_inventory live in the reservation service’s database, so one transaction can insert a reservation and update its nights (Xu’s choice, examined in the consistency step).',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Microservices behind a managed public API gateway that authenticates, rate-limits and routes by endpoint: hotel pages go to the hotel service, bookings to the reservation service (Xu). A CDN serves JavaScript bundles, images, video and static HTML.',
        'Hotel service: hotel and room details, which rarely change and are cached. Rate service: nightly prices for future dates. Reservation service: takes reservations and tracks inventory as rooms are reserved or released. Payment service: charges the guest, then marks the reservation paid or rejected.',
        'Staff use internal APIs, reachable only from internal tools behind a VPN. A hotel management service lets them view upcoming reservations, book for a guest or cancel, and forwards each change to the service that owns the data.',
        'The reservation service asks the rate service for the nightly rates that make up the total charge; services call each other over an RPC framework such as gRPC (Xu).',
        'Acing’s Airbnb version adds a listing service for hosts, an availability service shared by booking and listing, search on Elasticsearch and photos on a CDN, and splits searching and viewing from booking so each scales on its own.',
      ],
      diagram: `Guest app / web ──static assets──► CDN
      │ HTTPS
      ▼
Public API gateway (auth, rate limiting, routing by endpoint)
      ├──► Hotel service ──► hotel cache, Hotel DB
      ├──► Rate service ───► Rate DB
      ├──► Reservation service ──nightly rates──► Rate service
      │          │ one ACID transaction: check nights, reserve, insert
      │          ▼
      │     Reservation DB (reservation + room_type_inventory)
      └──► Payment service ──► Payment DB
                 └──paid / rejected──► Reservation service

Hotel staff ──VPN──► Internal API ──► Hotel management service
                                      (forwards to the owning service)`,
    },
    {
      name: 'Deep dive: the availability check and overbooking',
      points: [
        'Input (Xu): hotelId, roomTypeId, startDate, endDate and the number of rooms; output: whether every night has room. Step 1 selects date, total_inventory and total_reserved from room_type_inventory for that hotel, room type and date range.',
        'Step 2, in the application: every returned night must satisfy total_reserved + rooms ≤ total_inventory. In Xu’s example the nights hold 97, 96 and 95 of 100 rooms, so a one-room request passes.',
        'Overbooking is one factor in that test: total_reserved + rooms ≤ 110% × total_inventory, so a type with 100 rooms accepts up to 110 bookings a night.',
        'Count nights, not dates (our correction): a stay that checks out on 3 July uses the nights of 1 and 2 July. Xu’s query uses date BETWEEN startDate AND endDate, which also takes the checkout night unless endDate means the last night, so query date ≥ startDate and date < endDate.',
        'Booking then writes the same rows: SET total_reserved = total_reserved + rooms for each night, insert the reservation, commit. One full night rolls back the whole stay, which is why check, update and insert share one transaction; a cancellation decrements the nights in the transaction that changes the status.',
        'Decision: overbooking as a factor in the per-night check. Cost: when more guests arrive than rooms, the hotel must upgrade them to pricier types, which tend to have vacancies (Acing), or put them up at a neighboring hotel. DDIA (ch. 12) calls this a constraint loosened on purpose, backed by a compensation process; an Airbnb host has nothing to upgrade to, so Airbnb cannot overbook at all.',
      ],
    },
    {
      name: 'Deep dive: double clicks and idempotent reservations',
      points: [
        'Xu’s first concurrency problem: a guest clicks “book” twice, and two identical rows (same hotel, room type, dates and guest) land in the reservation table.',
        'Client fix: gray out or disable the button after the first click. It stops most double clicks, but a user can disable JavaScript and bypass it, so it is not enough.',
        'Server fix (Xu): when the guest has chosen room type and dates and clicks “continue”, the reservation service generates a reservation order with a reservation_id from a globally unique ID generator and shows it for review.',
        'The submit carries that reservation_id, which is the reservation table’s primary key, so a second submit violates the unique constraint and no second reservation can exist. Xu notes the key need not be the reservation_id; it is simply already there.',
        'The duplicate should get the first attempt’s result, not a bare error: catch the key violation and return the existing reservation and its status (general practice, not in the books).',
        'Decision: server-side idempotency on reservation_id, with button disabling only for comfort. Cost: an ID is minted for every reviewed order, about 30/s for 3 bookings/s, and a retry is safe only if the client resends the same ID.',
      ],
    },
    {
      name: 'Deep dive: two guests, one room left',
      points: [
        'The race (Xu, figure 7.11): 100 rooms, 99 reserved. Both transactions check and see one room left, both add one, both commit, and two guests hold the last room. Xu assumes the isolation level is not serializable.',
        'Option 1, pessimistic locking: SELECT … FOR UPDATE locks the night rows, so the second transaction waits, then reads 100 reserved and rolls back. Simple and safe under heavy contention, but locking several rows invites deadlocks and a slow transaction blocks everyone behind it; Xu does not recommend it here.',
        'Option 2, optimistic locking: add a version column, read it with the row, and write back version + 1 only if it is unchanged; otherwise abort and retry. No database locks and fast when conflicts are rare; Xu prefers a version number to a timestamp because server clocks drift.',
        'Its weakness: under heavy contention every client reads the same version, one wins each round and the rest retry, round after round. The result is correct, but the experience is miserable.',
        'Option 3, a database constraint: CHECK (total_inventory − total_reserved ≥ 0) rolls back the transaction that would make 101. Easy, but it fails often under contention, constraints are not versioned like code, and not every database supports them. With 10% overbooking it must read total_reserved ≤ 1.1 × total_inventory; Xu’s version would reject every overbooked room.',
        'Decision (Xu): optimistic locking, or the constraint, because reservations run at ~3 TPS and conflicts are rare. Cost: at a sellout most attempts on a hot hotel fail or retry, and guests who saw a free room are told it is gone.',
      ],
    },
    {
      name: 'Deep dive: double booking as write skew',
      points: [
        'DDIA’s pattern: a SELECT checks a precondition (rooms left, no overlapping booking), the application decides, then a write changes that precondition. Two concurrent transactions can both pass the check before either writes.',
        'With one counter row per night, both bookings write the same row: a lost update in DDIA’s terms, which is why Xu’s race ends at total_reserved = 100 after two bookings. PostgreSQL’s repeatable read detects lost updates and aborts one transaction, but MySQL’s repeatable read did not when DDIA was written, so the design should not lean on the isolation level.',
        'An atomic increment would reach 101 but still break the limit, because both checks read 99, so the guard has to be part of the write: a lock, a version, a constraint, or a conditional UPDATE … WHERE total_reserved + rooms ≤ 1.1 × total_inventory that rolls back unless every night changed. DDIA’s caveat: such compare-and-set writes are safe only if the database evaluates the condition on the latest committed row, not on an old snapshot.',
        'Single units are subtler: for an Airbnb listing, a seat or DDIA’s meeting room, the check looks for the absence of an overlapping booking and the write inserts a new row. That is a phantom: SELECT FOR UPDATE has no row to lock, snapshot isolation does not stop it, and the general cure is serializable isolation.',
        'Materializing conflicts (DDIA): pre-create a row per unit and time slot, then lock those rows. Xu’s inventory rows, filled 2 years ahead, and Acing’s availability table, one row per listing and date, are exactly that. Acing weighs deleting the rows of free dates to save space and rejects it, because high occupancy makes the saving small and hides how much storage to provision; DDIA gives a stronger reason: a missing row cannot be locked, so the phantom returns.',
        'Decision: per-night rows that every booking writes, guarded inside the write. Cost: DDIA calls materialized conflicts a last resort because concurrency control leaks into the data model; here the rows also carry the counts, but a night without a row is unguarded, so the daily job that extends them is critical.',
      ],
    },
    {
      name: 'Deep dive: holding inventory during checkout',
      points: [
        'Acing’s lock (15.2.5): when a guest opens a listing’s details, lock those dates for a few minutes. Other searches with overlapping dates stop returning the listing, and a guest who already has it in their results sees that it is locked and for how long.',
        'Mechanics (Acing 15.7–15.8): the availability service can lock a listing for a date range for a few minutes (five in Acing’s example), recorded in one row per listing and date whose state is available, locked or booked. The lock ends early if the guest goes back to searching, and it only reduces collisions: the booking still runs as a SQL transaction on the leader that checks, then writes under row locks.',
        'For a hotel a hold is a count, and Xu’s pending reservation already is one: total_reserved rises when the reservation is inserted, before payment. What Xu leaves open is expiry. We add expires_at, 5 minutes out, and a sweeper that cancels expired pending rows and decrements their nights in one transaction; payment flips pending → paid only while the row is still pending.',
        'Where the hold starts (our arithmetic on Xu’s funnel): at the detail page ~90,000 rooms would be held at any moment and 99% of the holds would never book; at submit, at most ~900. A room type has many interchangeable rooms, so hold at submit; a listing or a seat is one exact unit the guest picked, so Acing’s early lock is worth its cost there.',
        'Under contention: holds pass through the same per-night guard, so the race moves to the start of checkout and losers find out before they pay. Held rooms look sold out until released. A hotel offsets this with overbooking and upgrades, but an Airbnb host has one unit, so Acing accepts lost bookings rather than double bookings.',
        'Decision: a hold is a pending reservation that expires after 5 minutes, taken at submit for room types and at selection for single units. Cost: rooms held by guests who never pay cannot be sold until expiry, which loses bookings at a sellout, and the sweeper and the pay-versus-expire race must both be right.',
      ],
    },
    {
      name: 'Scaling: sharding and the inventory cache',
      points: [
        'At travel-site scale (booking.com or Expedia), Xu assumes 1,000× the load. The services are stateless and scale by adding servers; the database holds all the state and becomes the bottleneck.',
        'Shard by hotel_id: making or looking up a reservation starts from a hotel, so hash(hotel_id) % 16 keeps each booking on one shard. At Xu’s assumed 30,000 QPS, each of 16 shards takes 30,000 ÷ 16 ≈ 1,875 QPS, within one MySQL server’s capacity.',
        'Limits (ours): a hotel during a big event is still one shard and one set of rows, so sharding spreads hotels, not contention; a guest’s history across hotels needs a separate index by guest_id, or it becomes a query to every shard. Keep only current and future reservations in the hot shards and archive history to cold storage (Xu).',
        'Inventory cache (Xu): Redis keyed hotelID_roomTypeID_{date}, holding the rooms still free. The check-inventory read runs on the cache, so most ineligible requests never reach the database; a TTL drops past dates and LRU evicts cold ones. All 73 M keys at ~100 bytes each with Redis overhead would take ~7 GB (our estimate).',
        'Writes go to the database first and reach the cache asynchronously, from application code or through change data capture such as Debezium with a Redis sink (Xu). The cache can be wrong in either direction, which is harmless because the database rechecks every reservation: a guest who saw a free room is told someone just booked it, and a refresh shows the synced count.',
        'Acing’s counterpoint: skip the availability cache, because desirable rooms are booked and vanish from results quickly, so cached availability goes stale; serve searches from SQL followers and accept that a stale result ends in a 409, which is monitored. Decision: shard by hotel_id first and add the Redis cache only at travel-site scale. Cost: stale reads that end in errors, and one more copy to keep in sync.',
      ],
    },
    {
      name: 'Data consistency between services',
      points: [
        'Xu’s hybrid: the reservation service owns both the reservation and the room_type_inventory tables in one relational database, so reserving (insert the reservation, update its nights) is one ACID transaction. Every concurrency fix above depends on that.',
        'A purist split gives inventory its own service and database. One logical booking becomes two local transactions, and if the reservation write fails after the inventory update, the inventory must be rolled back: one happy path, many failure paths (Xu).',
        'Two-phase commit makes the two commits atomic, all or nothing, but it is a blocking protocol: one failed node halts progress until it recovers, and it performs poorly (Xu).',
        'A saga chains local transactions, each publishing a message that triggers the next, and runs compensating transactions to undo earlier steps when one fails, so it is only eventually consistent (Xu). Acing treats a booking that writes both the booking and availability databases as such a distributed transaction (chapter 5).',
        'Decision (Xu): keep reservations and inventory in one database, because the extra machinery is not worth it here. What it gives up: inventory cannot be owned, deployed or scaled apart from reservations, and payment still crosses a service boundary, so reserve-then-pay is a two-step saga in practice: the pending reservation, then the charge, with rejected plus releasing the nights as the compensation (our reading).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Double submit or client retry: the same reservation_id hits the primary key, and the service returns the existing reservation (Xu’s key, our response).',
        'Payment fails: the reservation becomes rejected and its nights are released in the same transaction; Acing’s booking service likewise cancels the booking and frees the listing when payment fails.',
        'Payment outcome unknown after a timeout: never release a hold on a guess. Make the hold outlast the payment timeout, have the sweeper ask the payment service for the outcome by reservation_id first, and refund a charge that succeeds after its hold expired, or re-reserve if a room is still free (general practice, not in the books).',
        'Clock skew (Acing): client and server clocks never agree exactly, so the countdown needs a buffer. Acing’s chapter 15 shows a 6-minute timer over a 5-minute lock, its chapter 2 edit lock a 10-minute timer under a 12-minute window; for the guest holding the room the second direction is the safe one, so nobody pays on a lapsed hold.',
        'Database loss: replicas across availability zones or regions remove the single point of failure (Xu); during a failover bookings pause while hotel and rate pages keep serving from caches (ours).',
        'Cache or CDC down: Redis is only a filter, so read inventory from the database with load shedding; if CDC stalls, the cache drifts and more guests get “just booked” errors, so alert on CDC lag.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Funnel conversion per step, from detail page (300 QPS) to booking page (30) to reservation (3), with an alert when the share of started flows that complete drops (Acing’s low funnel conversion).',
        'Anomaly detection on booking and cancellation rates (Acing), and on hold rates (ours): a spike can mean a bot grabbing inventory or a broken payment path.',
        'Contention: version-check failures or constraint violations per hotel and night, and 409s at submit; Acing alerts when too many bookings hit listings that are no longer available.',
        'Holds: active holds, expiries per minute, pending reservations older than the hold time (a stuck sweeper) and charges that arrive after their hold expired, which should be near zero.',
        'Invariants: nights where total_reserved exceeds 110% of total_inventory must be zero, and a nightly job compares each night’s total_reserved with its count of live reservations (our addition); either breach pages someone.',
        'Cache health: CDC lag in seconds, and the share of cache-approved requests that the database then rejects.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a relational database with one room_type_inventory row per hotel, room type and night; reservations and inventory in one database owned by the reservation service; reservation_id as the idempotency key; optimistic locking or a constraint for the last room, with 10% overbooking in the check; holds as expiring pending reservations; sharding by hotel_id and a Redis inventory cache, with the database deciding.',
        'Tradeoffs accepted: failed attempts and retries when a hot hotel sells out, rooms held by guests who never pay, a reservation service that owns inventory instead of a pure microservice split, and cached availability that can be stale.',
        'Next steps: search on Elasticsearch with fuzzy matching (Acing), dynamic pricing in the rate service, notifications for confirmed and abandoned bookings, a regulations service for local rules (Acing), and multi-region deployment.',
      ],
    },
  ],
  summary:
    'A hotel chain with 5,000 hotels and 1 M rooms books about 240,000 stays a day, ~3 per second, with 30 QPS on the booking page and 300 on detail pages, so a relational database with ACID transactions fits. Guests book a room type, so the core table is room_type_inventory: one row per hotel, room type and night with total_inventory and total_reserved, 73 M rows for two years. The reservation service owns that table and the reservations, so a booking checks every night against 110% of total_inventory (10% overbooking), increments total_reserved and inserts a pending reservation in one transaction. A reservationID issued when the guest reviews the order is the idempotency key, so a double click hits the primary key. Two guests racing for the last room are a check-then-write race (DDIA’s write skew, made a row conflict by the per-night rows), stopped by optimistic locking or a constraint, which suit rare conflicts. The pending reservation is the hold: it expires after a few minutes and a sweeper returns the nights, accepting some lost bookings, which hotels offset by overbooking but Airbnb hosts cannot. At travel-site scale, shard by hotel_id and add a Redis inventory cache fed by CDC, with the database as the final check.',
};

export const practice = {
  prompt:
    'Design a hotel reservation system for a chain of 5,000 hotels with 1 million rooms. Guests book a room type for a date range on the website or app, pay in full when booking and may cancel; prices change daily, and the hotel allows 10% overbooking.',
  stages: [
    {
      q: 'What do you clarify before designing the hotel reservation system?',
      sample:
        'The scale: a chain of 5,000 hotels with 1 million rooms, booked through the chain’s website and app. Guests reserve a room type rather than a room number, pay in full when booking and can cancel; the hotel allows 10% overbooking, and prices change by date. Search is out of scope, and I would ask how long a guest may hold a room while paying.',
      keywords: [
        ['5,000 hotels', 'hotels'],
        ['room type', 'room types'],
        ['pay in full', 'pay'],
        ['cancel', 'cancellation', 'canceled', 'cancelled'],
        ['overbooking', 'overbook'],
        ['price', 'prices', 'pricing', 'rate'],
      ],
    },
    {
      q: 'Estimate the reservation rate, the QPS of each page in the booking flow and the size of the inventory table.',
      sample:
        '1 million rooms at 70% occupancy with 3-night stays gives about 233,000 new reservations a day, roughly 3 per second. If 10% of users move on at each step, the detail page sees about 300 QPS, the booking page 30 and the reserve step 3. The inventory table has 5,000 hotels × 20 room types × 730 days ≈ 73 million rows, a few GB, so one database with replicas is enough.',
      keywords: [
        ['3 per second', 'per second', 'tps'],
        ['70%', 'occupancy'],
        ['300', 'detail page'],
        ['10%', 'funnel'],
        ['73 million', 'rows'],
        ['one database', 'single database', 'replicas'],
      ],
    },
    {
      q: 'Which APIs and tables does the design need, and why a relational database?',
      sample:
        'REST endpoints for hotels and rooms, with writes restricted to hotel staff, and for reservations: GET to list or view, POST to reserve and DELETE to cancel. POST /v1/reservations carries the hotel, roomTypeID, dates and a reservationID that is the idempotency key. The room_type_inventory table has the primary key (hotel_id, room_type_id, date) with total_inventory and total_reserved, and a reservation moves from pending to paid, canceled or rejected. A relational database fits because the workload is read-heavy and ACID transactions prevent double reservations.',
      keywords: [
        ['post', 'reservations'],
        ['reservationid', 'reservation_id', 'idempotency key'],
        ['room_type_inventory', 'inventory table'],
        ['total_reserved', 'total_inventory'],
        ['pending', 'status'],
        ['acid', 'relational'],
      ],
    },
    {
      q: 'Walk through the main services and what happens when a guest books a room.',
      sample:
        'A public API gateway authenticates, rate-limits and routes to the hotel, rate, reservation and payment services, while a CDN serves static assets. When the guest reviews the order, the reservation service issues a reservationID and prices the stay from the rate service. On submit it checks every night in room_type_inventory, increments total_reserved and inserts a pending reservation in one transaction, because reservations and inventory share its database. The payment service then charges the guest and marks the reservation paid or rejected.',
      keywords: [
        ['api gateway', 'gateway'],
        'reservation service',
        ['rate service', 'rate'],
        ['payment service', 'payment'],
        ['one transaction', 'same database', 'transaction'],
        ['paid', 'rejected'],
      ],
    },
    {
      q: 'Two guests try to book the last room of a type at the same moment, and one of them double-clicks. How do you prevent double booking?',
      sample:
        'The double click is handled by the reservationID: it is the primary key, so the second insert violates the unique constraint. For the last room, both transactions read 99 of 100 reserved and both pass the check, so the guard must be part of the write. Pessimistic locking with SELECT FOR UPDATE serializes them but risks deadlocks; optimistic locking adds a version column and retries on a conflict; a database constraint rejects the overbooked row. At about 3 bookings per second conflicts are rare, so I would use optimistic locking or the constraint, set to allow 110% for overbooking.',
      keywords: [
        ['unique constraint', 'primary key', 'idempotency'],
        ['pessimistic', 'select for update', 'lock'],
        ['optimistic', 'version'],
        ['constraint', 'check constraint'],
        ['retry', 'retries', 'retried'],
        ['conflict', 'contention', 'race'],
      ],
    },
    {
      q: 'A guest holds the last room while paying. How long is the hold, what happens if it expires or the payment fails, and what does holding cost the business?',
      sample:
        'The hold is the pending reservation itself: total_reserved already counts it, and an expires_at a few minutes out, five in Acing’s example, bounds it. A sweeper cancels expired holds and returns their nights in one transaction; a failed payment marks the reservation rejected and releases the rooms; a charge that lands after expiry is refunded. The cost is lost bookings, since held rooms look sold out to everyone else; a hotel can absorb that with 10% overbooking and upgrades, but an Airbnb host cannot, so Airbnb accepts lost bookings rather than double bookings.',
      keywords: [
        ['pending', 'hold', 'held'],
        ['expiry', 'expire', 'expired', 'expires'],
        ['release', 'released', 'return', 'returned'],
        ['refund', 'refunded'],
        ['lost bookings', 'lost booking'],
        ['overbooking', 'overbook', 'upgrade', 'upgraded'],
      ],
    },
  ],
  summary:
    'I would build microservices behind an API gateway and let the reservation service own both reservations and a room_type_inventory table: one row per hotel, room type and night with total_inventory and total_reserved, 73 M rows for two years. Load is low, about 240,000 bookings a day or 3 per second, with 30 and 300 QPS on the booking and detail pages, so a relational database with ACID transactions fits. A booking checks every night against 110% of total_inventory, increments total_reserved and inserts a pending reservation in one transaction; the reservationID issued at review time is the idempotency key, so a double click hits the primary key. Two guests racing for the last room are stopped by optimistic locking or a constraint, which suit rare conflicts. The pending reservation is the hold: it expires after a few minutes and a sweeper returns the rooms, at the price of some lost bookings. At larger scale I would shard by hotel_id and put a Redis inventory cache in front, with the database as the final check.',
};
