/** Design an electronic stock exchange: deterministic order matching on a microsecond critical path (Xu Vol. 2 ch. 13, DDIA ch. 7–9). */
export const guided = {
  id: 'stock-exchange',
  title: 'Design a Stock Exchange',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['matching engine', 'order book', 'sequencer', 'event sourcing', 'mmap', 'low latency'],
  concepts: [
    'back-of-envelope',
    'latency-numbers',
    'latency-throughput',
    'availability-nines',
    'vertical-horizontal-scaling',
    'event-sourcing-cqrs',
    'consensus',
    'leader-election',
    'failover-split-brain',
    'multi-region-dr',
  ],
  refs: [
    { src: 'xu2', ch: 13 },
    { src: 'ddia', ch: 9, sec: 'Total Order Broadcast' },
    { src: 'ddia', ch: 7, sec: 'Actual Serial Execution' },
    { src: 'ddia', ch: 8, sec: 'Process Pauses' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'Xu’s scope: stocks only (no options or futures) and normal trading hours (no after-hours trading). Clients place new limit orders and cancel them; replacing orders, market orders and conditional orders are out.',
        'Clients receive matched trades in real time and can view the real-time order book, the list of buy and sell orders for a symbol.',
        'Scale: at least tens of thousands of users trading at the same time, at least 100 symbols and billions of orders a day. That is a small-to-medium exchange, but the design must extend to more symbols and users, a common follow-up (Xu).',
        'Risk checks, because an exchange is a regulated facility: simple rules such as at most 1 M shares of Apple per user per day. Xu’s order manager section restates the limit as $1 M of daily trade volume, so agree on the unit with the interviewer.',
        'Wallet: a user must have sufficient funds to place an order, and the funds for an order still waiting in the book are withheld, so they cannot be spent twice (Xu).',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Availability: at least 99.99%. For an exchange even seconds of downtime harm its reputation (Xu).',
        'Fault tolerance: fast recovery that limits the impact of a production incident.',
        'Latency: a round trip at the millisecond level, from the moment an order enters the exchange until it returns as a filled execution, judged at the 99th percentile, because a persistently high p99 gives some users a terrible experience (Xu).',
        'Security: account management with a KYC (Know Your Client) identity check before an account opens, and protection against distributed denial-of-service (DDoS) attacks on public resources such as market data pages (Xu).',
        'Determinism and fairness: the same sequence of orders must always produce the same executions, and no participant may receive market data earlier than others. Xu builds both into the design rather than listing them here.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Inputs (Xu): 100 symbols and 1 B orders a day, all within NYSE hours, 9:30 am to 4:00 pm Eastern, Monday to Friday: 6.5 hours of trading.',
        'Average: 1 B ÷ (6.5 × 3,600 s = 23,400 s) ≈ 43,000 orders/s. Peak: 5× ≈ 215,000 orders/s, because volume spikes right after the open and before the close (Xu).',
        'Per-order budget (our arithmetic): one single-threaded matching loop serving every symbol at peak has 1 s ÷ 215,000 ≈ 4.7 µs per order, so no network call (~500 µs), disk wait or lock may sit inside it. Spreading symbols over several loops multiplies the budget.',
        'Event log (assumed ~100 bytes per event and ~2 events per order, such as new plus fill or cancel): 1 B × 2 × 100 B ≈ 200 GB per trading day, ~43 MB/s at peak, well within sequential-write bandwidth, archived after the close.',
        'Downtime: 99.99% allows 86,400 s × 0.0001 = 8.64 s a day (Xu); counted over the 6.5-hour session alone it is 23,400 s × 0.0001 ≈ 2.3 s (our arithmetic), which only automatic failover can meet.',
      ],
    },
    {
      name: 'Business knowledge 101',
      points: [
        'Brokers such as Charles Schwab, Robinhood, E*Trade and Fidelity give retail clients a friendly interface to place trades and view market data, and send the orders on to the exchange; most retail clients trade through one.',
        'Institutional clients trade large volumes with specialized software. Pension funds trade rarely but in size and split orders to limit market impact; market-making hedge funds earn commission rebates and need low-latency access, not a web page (Xu).',
        'Limit order: a buy or sell at a fixed price, which may not match at once or may match only partly. Market order: no price; it executes immediately at the prevailing price, giving up cost for certainty of execution.',
        'Market data levels (US): L1 is the best bid (the highest price a buyer will pay) and best ask (the lowest a seller will take) with quantities, such as ask 100.10 × 1,800 and bid 100.08 × 2,000. L2 adds more price levels; L3 shows each queued order’s quantity at every level.',
        'Candlestick: the open, close, high and low prices of one interval, commonly 1 minute, 5 minutes, 1 hour, 1 day, 1 week or 1 month. The body spans open to close and the shadows reach the high and low.',
        'FIX (Financial Information eXchange, created in 1991): a vendor-neutral protocol for securities transaction messages, written as tag=value pairs such as 55=MSFT for the symbol and 38=15 for the quantity (the tag meanings are FIX’s own, not explained in the books).',
      ],
    },
    {
      name: 'API',
      points: [
        'REST between brokers and the client gateway (Xu); institutions such as hedge funds probably need a faster protocol with the same functions. POST /v1/order { symbol, side (buy or sell), price, quantity }, authenticated → { id, creationTime, filledQuantity, remainingQuantity, status (new, canceled or filled), … }; 200, 40x for parameter or access errors, 500.',
        'Cancel is in scope, but Xu’s API has no endpoint for it (our addition): DELETE /v1/order/{id} → status canceled, or an error if the order has already matched, which Xu’s matching code reports as CANNOT_CANCEL_ALREADY_MATCHED.',
        'GET /v1/execution?symbol=&orderId=&startTime=&endTime=, authenticated → executions[] { id, orderId, symbol, side, price, orderType (limit or market), quantity }. orderId is optional and times are epoch values.',
        'GET /v1/marketdata/orderBook/L2?symbol=&depth= → { bids[], asks[] }, each entry a price and a size, with depth counted per side.',
        'GET /v1/marketdata/candles?symbol=&resolution=&startTime=&endTime= → candles[] { open, close, high, low }, where resolution is the window length in seconds.',
        'Numbers: Xu types price and quantity as Long, so prices travel as integers, which we read as counts of the product’s tick size. His candle response types prices as Double; keeping integers everywhere avoids rounding errors (our suggestion).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Product (Xu): product type, trading symbol, UI display symbol, settlement currency, lot size, tick size and so on. It rarely changes and is used mostly for display, so any database works and it caches well.',
        'Order, the inbound instruction: orderID (UUID), productID, symbol, side, price, quantity, orderType, timeInForce, orderStatus, userID, accountID, clientOrderID, broker, entryTime, transactionTime. Execution, or fill, the outbound result: execID, orderID, price, quantity, side, execStatus and fee fields. An order has zero or more executions; every match yields two, one per side.',
        'Where they live (Xu): the trading path never touches a database. It matches against in-memory order books (deep dive below) and persists orders and executions in the sequencer’s event store, on disk or in shared memory, for fast recovery, archived after the close; the reporter writes them to a database for reconciliation and tax reporting.',
        'Candlestick: open, close, high, low, volume, timestamp and interval; a chart is a linked list of sticks that gains a new stick each time an interval ends. Many symbols × many intervals cost a lot of memory, so Xu pre-allocates ring buffers and persists older sticks to disk.',
        'Market data store: an in-memory columnar database such as KDB for real-time analytics, moved to a historical database after the close (Xu).',
        'Partition key: the symbol. Each symbol’s order book is independent, so symbols can be spread over matching engines while each symbol stays on one engine and keeps a single order (general practice, not in the books, though Xu’s gateway diagram routes to “sharded services”).',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Three flows (Xu): the trading flow is the critical path, where everything must be fast; the market data flow and the reporting flow are off it and have looser latency requirements.',
        'Trading flow, steps 1–6: a client places an order in the broker’s app (1); the broker sends it to the exchange (2); the client gateway validates, rate-limits, authenticates and normalizes it (3); the order manager runs risk checks against the risk manager’s rules (4–5) and verifies the wallet holds sufficient funds (6).',
        'Steps 7–14: the order passes through the sequencer to the matching engine (7–9); a match emits two executions (fills), one for each side; orders and executions are both sequenced, so a replay reproduces the same matches; the executions travel back to the client (10–14).',
        'Market data flow (M1–M3): the matching engine streams executions to the market data publisher (MDP), which builds candlestick charts and order books and sends them to the data service; it stores them for real-time analytics, and brokers fetch them for their clients.',
        'Reporting flow (R1–R2): the reporter merges fields from orders and executions, such as client_id, price, quantity, order_type, filled_quantity and remaining_quantity, and writes consolidated records to a database for trading history, tax, compliance and settlement. Accuracy matters more than latency here.',
      ],
      diagram: `1–14 critical path · M market data flow · R reporting flow
client ◄──1/14──► broker ◄──2/13──► client gateway
                                    (auth, validation, rate limit,
                                     normalization)
                                       ▲ │ 3
                                    12 │ ▼
                                    order manager ─R1─► reporter ─R2─► DB
                                    (risk check 4–5, wallet 6)
                                       ▲ │ 7
                                    11 │ ▼
                                    sequencer
                                       ▲ │ 8
                                    10 │ ▼
                                    matching engine (order books, 9)
                                       │ M1: executions
                                       ▼
broker ◄──M3── data service ◄──M2── market data publisher
               (order books, candlesticks)`,
    },
    {
      name: 'Trading flow components',
      points: [
        'Matching engine, or cross engine (Xu): it keeps each symbol’s order book, matches buy and sell orders into two executions, and distributes the execution stream as market data. Replaying a known sequence of orders must yield the same sequence of executions; that determinism is the foundation of high availability.',
        'Sequencer: stamps every incoming order, and every pair of outgoing executions, with a sequence ID, through separate inbound and outbound instances. The IDs are consecutive, so a missing number is easy to spot. Xu’s reasons: timeliness and fairness, fast recovery and replay, and an exactly-once guarantee.',
        'The sequencer is also the message queue to and from the matching engine and the event store for orders and executions, much like two Kafka streams; Xu would use Kafka if its latency were lower and more predictable.',
        'Order manager: sends each order for risk checks, checks the wallet and holds the funds, and forwards only the attributes matching needs, to shrink messages; executions return through it to the brokers. Its state transitions, tens of thousands of cases in a real exchange, are its main complexity, which suits event sourcing (Xu).',
        'Client gateway: authentication, validation, rate limiting, normalization and FIXT support, kept lightweight because it is on the critical path; complex work belongs in the matching engine and risk checks. Separate gateways serve web and app users (HTTP), brokers and other API users (FIX), and colocated broker engines (Xu).',
      ],
    },
    {
      name: 'Deep dive: the order book and matching',
      points: [
        'Requirements and structure (Xu): O(1) add, cancel and match, constant-time volume per price level, fast best bid and ask, and iteration over levels. An OrderBook holds a buy and a sell book (price → PriceLevel), best bid and best offer pointers, and an orderMap (orderID → order); a PriceLevel keeps its orders in arrival order.',
        'Why a doubly-linked list: placing an order appends at the tail and matching removes from the head, both O(1). Cancel finds the order through orderMap in O(1) and unlinks it with its own previous and next pointers; a plain or singly-linked list would need an O(n) walk.',
        'Example (Xu’s fig. 13.13): asks at 100.10 are 200, 400, 1,100 and 100, and at 100.11 900, 700 and 400. A market buy for 2,700 takes all of 100.10 and the first 900 at 100.11, so the best ask becomes 100.11 and the spread widens from 0.02 to 0.03.',
        'FIFO matching (Xu): at a price level the earliest order fills first. Variants exist, such as FIFO with a lead market maker (LMM), who receives a negotiated share ahead of the queue; CME lists more, and dark pools also run matching algorithms.',
        'Xu’s pseudocode rejects any event whose sequence ID is not the next one expected. Its match loop scans only the level at the order’s own price and deletes partly filled resting orders; a correct engine walks levels from the best price to the limit, shrinks partial fills in place and rests any remainder (our correction).',
        'Decision: per-symbol books of price levels holding doubly-linked FIFO queues, plus an order map. Cost: two pointers and a map entry per order, and a new price level must be linked between its neighbors, which needs a sorted index or an array indexed by price tick (general practice, not in the books).',
      ],
      diagram: `sell  100.11   900 ↔ 700 ↔ 400
      100.10   200 ↔ 400 ↔ 1,100 ↔ 100     ◄ best ask (1,800 in total)
buy   100.08   500 ↔ 600 ↔ 900             ◄ best bid; a match removes
                                             the head (500)
      100.07   100 ↔ 700 ↔ [200]           place: append at the tail
      100.06   1,100 ↔ [400] ↔ 300 ↔ 200   cancel: orderMap finds 400,
                                             then it is unlinked in place
limitMap: price → PriceLevel; each level is a doubly-linked list, oldest
first; orderMap: orderID → order`,
    },
    {
      name: 'Deep dive: performance on the critical path',
      points: [
        'Latency is the sum of execution times along the critical path, and it must be low and stable, judged by p99 (Xu). Two levers: fewer tasks on the path, and less time per task, by cutting network and disk use and execution time.',
        'Fewer tasks: the path is only gateway → order manager → sequencer → matching engine; everything else, even logging, moves off it.',
        'Where the time goes (Xu’s numbers): a network round trip is ~500 µs, so several hops add single-digit milliseconds, and the sequencer’s disk writes add tens more, for tens of milliseconds end to end. Modern exchanges have cut that to tens of microseconds.',
        'One server: put the critical-path components on a single server, as some large exchanges do with almost everything, and connect them by a message bus built on mmap(2) over a file in /dev/shm, a memory-backed file system, so no message touches disk or network and a send takes under a microsecond.',
        'Application loops: each component is a process whose single thread polls for tasks in a while loop, pinned to a fixed CPU core. No context switches and, with one thread updating state, no locks or lock contention. DDIA’s serial execution makes the same trade: no coordination, one core of throughput.',
        'Decision: one server, pinned application loops and an mmap message bus. Cost: harder code, because a long task blocks every task behind it (one slow transaction stalls a serial loop, as DDIA puts it); the server is a single point of failure; and capacity is one machine’s.',
      ],
      diagram: `one server; each component is a process with one application loop
(a single thread pinned to a CPU core, polling for tasks)

  order manager      matching engine      market data publisher
       ▲ ▼                 ▲ ▼                     ▲ ▼
  ════════ mmap message bus over /dev/shm: a send takes < 1 µs ════════
     ▲ ▼            ▲ ▼               ▲ ▼                    ▲ ▼
  reporter       logging       aggregated risk check     position keeper`,
    },
    {
      name: 'Deep dive: event sourcing and determinism',
      points: [
        'Why (Xu): a table of current order states cannot show how an order got there; an immutable log of state-changing events can. Replaying NewOrderEvent (sequence 100) and OrderFilledEvent (101) rebuilds the order. Each entry holds a sequence number, an event type and an SBE-encoded payload.',
        'Flow (Xu’s fig. 13.18): the gateway translates FIX into FIX over SBE (Simple Binary Encoding) and writes a NewOrderEvent; the order manager inside the matching engine validates it, updates its order state and passes it to the matching core; a match appends an OrderFilledEvent; the MDP and the reporter subscribe to the event store.',
        'Two changes from the high-level design (Xu): the order manager becomes a library embedded in each component, since a central one would add latency, and replay keeps the copies identical; and the sequencer only stamps, as the single writer that pulls each component’s events from its ring buffer, so writers never contend for the store.',
        'Functional determinism: the same events in the same order give the same results, so only event order may influence matching, never wall-clock time, and a replay can run events back to back instead of at their original pace (Xu). DDIA calls this state machine replication: total order broadcast feeding identical replicas.',
        'Latency determinism: nearly the same latency for every trade, tracked at p99 or p99.99 with HdrHistogram. Spikes need investigating, such as JVM safepoints and stop-the-world garbage collection (Xu), which DDIA notes has paused processes for minutes.',
        'Decision: one mmap event store per server with a single sequencer and embedded order managers. Cost: the sequencer is a serial step that needs a backup ready to take over (Xu), and matching code must stay deterministic, with no timers, randomness or unordered iteration (general practice, not in the books).',
      ],
      diagram: `gateway (FIX → SBE) ──► its ring buffer ──┐
matching engine     ──► its ring buffer ──┤ pull
                                          ▼
                  sequencer, the only writer: stamps 100, 101, 102, …
                                          │ append
                                          ▼
event store (mmap): 100 NewOrderEvent │ 101 OrderFilledEvent │ …
entry = sequence | event type | SBE-encoded payload
      │ subscribe; each subscriber embeds its own order manager
      ├──► matching engine (validate, update state, matching core)
      ├──► market data publisher
      └──► reporter`,
    },
    {
      name: 'Deep dive: high availability and fault tolerance',
      points: [
        'Target (Xu): 99.99% leaves 8.64 s of downtime a day, so recovery must be almost immediate. Find the single points of failure, above all the matching engine, and run redundant instances; detect failure and decide on failover fast. Stateless gateways scale horizontally; the order manager and matching engine must copy state.',
        'Hot–warm (Xu’s fig. 13.20): the warm matching engine processes exactly the same events as the hot one but publishes nothing. When the hot one fails, the warm one takes over at once and starts publishing; a restarted engine rebuilds its state from the event store. Heartbeats from the engine flag trouble early.',
        'Across machines: hot–warm alone stops at one server, so whole servers become hot or warm and the entire event store is replicated to every warm server, for example by reliable UDP broadcast as in Aeron; that replication takes time (Xu).',
        'Raft (Xu): in case the warm servers fail too, core data is replicated to data centers in several cities. Five servers keep their own mmap event stores; the leader replicates with AppendEntries RPCs, an operation needs ⌊n/2⌋ + 1 = 3 votes, and a follower that misses heartbeats starts an election.',
        'Recovery targets (Xu): RTO, how long the business can be down without significant harm, must be seconds, which requires automatic failover, with services ranked by priority and a degradation strategy for a minimum service level. RPO, the tolerated data loss, is near zero, which majority-held copies in Raft provide.',
        'Decision: hot–warm engines, whole-server replication and a 5-node Raft cluster. Cost: an event counts only once a majority holds it, so followers in distant cities would add a wide-area round trip to the critical path; a nearby quorum with asynchronous copies further away trades a little RPO for latency (our note, not in the books).',
      ],
      diagram: `   ┌───────────── event store (mmap) ◄──── OrderFilledEvent ────┐
   │ same events, same order      │                             │
   ▼                              ▼                             │
 matching engine (warm)       matching engine (hot) ────────────┘
 matches, publishes nothing;  matches and publishes fills
 takes over at once on failure
 event store ─AppendEntries RPCs─► 4 Raft followers on other servers,
 each with its own mmap event store; an entry commits with 3 of 5
 votes (⌊5/2⌋ + 1), and missed heartbeats start an election`,
    },
    {
      name: 'Deep dive: market data publishing and fairness',
      points: [
        'The market data publisher (MDP) rebuilds order books and candlesticks from matched results and publishes them. Depth is tiered: retail clients see 5 levels of L2 by default and pay to see 10. Memory is bounded, so each chart keeps a fixed number of recent sticks (100 in Xu’s figure) and persists the rest.',
        'Ring buffers: a fixed-size circular queue whose head joins its tail; space is pre-allocated, so producers write and consumers pull with no object creation or deallocation, and no locks. Padding keeps the ring buffer’s sequence number out of any cache line shared with other data (Xu).',
        'Fairness: seeing data earlier than others is like seeing the future, so a regulated exchange must deliver market data to every receiver at the same time. If the MDP sends in subscriber-list order, set by who connected first, clients race to connect at the open; assigning subscribers a random order helps (Xu).',
        'Multicast: unicast goes to one host, broadcast to a whole subnetwork, multicast to a group of hosts that may span subnetworks. Receivers in one multicast group get the data at the same time in theory, but UDP can drop datagrams, so a retransmission scheme such as NACK-oriented reliable multicast fills the gaps (Xu).',
        'Colocation: brokers’ and hedge funds’ servers placed in the exchange’s data center, where order latency is essentially proportional to cable length. Xu treats it as a paid VIP service that does not break fairness.',
        'Decision: an MDP built on ring buffers, with tiered depth, publishing by multicast over reliable UDP. Cost: retransmission machinery for UDP, memory limits that push older candlesticks to disk, and fairness that still depends on equal cable runs for colocated clients (general practice, not in the books).',
      ],
    },
    {
      name: 'Failure handling and network security',
      points: [
        'Matching engine or order manager failure: the warm instance, already holding identical state, takes over and starts publishing; a restarted instance recovers by replaying the event store (Xu).',
        'Server or data-center loss: Raft elects a new leader whose event store already holds every committed event, so RPO stays near zero (Xu); the gateways are stateless and need no recovery.',
        'Gaps and duplicates: every consumer expects the next sequence ID, and Xu’s matching code rejects any other event as OUT_OF_ORDER, so a lost message is noticed and a repeated one ignored, which is how sequencing gives exactly once. Closing a gap by refetching the missing range from the event store is our reading.',
        'Bad failovers (Xu): false alarms trigger needless failovers, and a bug that crashes the primary can crash the backup after failover, since it replays the same events. Fail over manually while a system is new, automate once operational experience builds, and use chaos engineering to surface edge cases sooner.',
        'Off-path and dependency failures: an MDP or reporter crash leaves trading running, and each rebuilds by replaying the event store; if risk checks cannot run, reject new orders rather than skip the check (general practice, not in the books).',
        'DDoS on public interfaces (Xu): isolate public services and data from private ones, with read-only copies; cache rarely changing data; prefer cacheable URLs such as /data/recent, also cached at the CDN, over query strings an attacker can vary (?from=123&to=456); keep safelists and blocklists; and rate-limit.',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Xu’s chapter covers latency measurement and heartbeats; the other signals below are general practice, not in the books.',
        'Critical-path latency at p99 and p99.99 for each hop (gateway, order manager, sequencer, matching engine), recorded with HdrHistogram (Xu), with alerts on gradual drift as well as spikes.',
        'Determinism and replication: events rejected as out of order, how far each warm engine and Raft follower trails the leader, and whether a replay of the day reproduces its executions exactly.',
        'Failover health: matching-engine heartbeats, failovers and Raft elections; page on any unplanned failover during trading hours, given a session budget of ~2.3 s of downtime.',
        'Order flow: orders per second against the 215,000/s peak, rejects by reason (risk limit, insufficient funds, invalid order), cancels that arrive after a match, and load per symbol to catch a hot one.',
        'Market data and the edge: delay from fill to subscriber, multicast retransmission requests, the spread of arrival times across subscribers (the fairness metric), and requests and rate-limit hits per client at the gateways.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a critical path of gateway → order manager → sequencer → matching engine on one server, joined by an mmap bus and run by pinned single-threaded loops; per-symbol order books of doubly-linked FIFO levels; an event store with one sequencer; hot–warm engines plus Raft across data centers; market data multicast from executions.',
        'Tradeoffs accepted: one machine’s capacity per matching engine, deterministic code that is harder to write, majority replication on the commit path, and UDP retransmission machinery in exchange for fair distribution.',
        'Xu’s closing view: a big exchange may well run on one gigantic server or even one process. Many crypto exchanges deploy on cloud infrastructure, and automatic market making (AMM) in decentralized finance needs no order book at all.',
        'Next steps (our suggestions, not in the books): replace and market orders, after-hours sessions, symbols sharded over more matching engines as the count grows past 100, and a richer risk engine.',
      ],
    },
  ],
  summary:
    'An exchange for 100 symbols and 1 B orders a day handles ~43,000 orders/s over the 6.5-hour session and ~215,000/s at the open and close, with millisecond p99 round trips and 99.99% availability. On the critical path a lightweight client gateway authenticates, validates, rate-limits and normalizes orders; the order manager runs risk checks and holds wallet funds; a sequencer stamps orders and executions with consecutive IDs; and the matching engine keeps per-symbol order books of price levels, each a doubly-linked FIFO list indexed by an order map, so placing, matching and canceling are O(1). Market data and reporting run off the path. To reach microseconds, the critical components share one server as single-threaded loops pinned to CPU cores and talk over an mmap bus; an mmap event store with a single sequencer makes matching deterministic, so a warm engine mirrors the hot one and Raft replicates the store across data centers. Ring buffers and multicast deliver market data to everyone at once.',
};

export const practice = {
  prompt:
    'Design an electronic stock exchange for at least tens of thousands of concurrent users and 100 symbols: clients place and cancel limit orders, receive matched trades in real time and view the order book, with billions of orders a day, millisecond round-trip latency at p99, 99.99% availability and simple risk checks.',
  stages: [
    {
      q: 'What do you clarify before designing the exchange?',
      sample:
        'Only stocks during normal trading hours; clients place new limit orders and cancel them, receive matched trades in real time and view the real-time order book. The scale is at least tens of thousands of concurrent users, 100 symbols and billions of orders a day. The exchange is regulated, so it runs simple risk checks such as a daily share limit per user, and the wallet must hold funds for orders resting in the book. Non-functional needs are 99.99% availability, fault tolerance, millisecond round trips judged at p99, KYC and DDoS protection.',
      keywords: [
        ['stocks', 'stock'],
        ['limit order', 'limit orders'],
        ['cancel', 'canceling'],
        ['100 symbols', 'symbols'],
        ['risk checks', 'risk check'],
        ['p99', '99th percentile', '99.99'],
      ],
    },
    {
      q: 'Estimate the average and peak order rate, and what it implies for the matching engine.',
      sample:
        '1 billion orders over a 6.5-hour session of 23,400 seconds is about 43,000 orders per second on average, and the open and close create a 5× peak of about 215,000. A single-threaded matching loop serving every symbol at that peak has under 5 microseconds per order, so a network round trip of about 500 microseconds cannot sit inside it. At about 100 bytes per event and two events per order, the log grows by roughly 200 GB a day.',
      keywords: [
        ['43,000', '43000'],
        ['215,000', '215000', 'peak'],
        ['6.5 hours', '23,400', '6.5'],
        ['microseconds', 'microsecond'],
        ['round trip', '500'],
      ],
    },
    {
      q: 'What do the order API and the order book data structure look like?',
      sample:
        'POST /v1/order takes the symbol, side, price and quantity and returns the order ID, status and filled and remaining quantities; a cancel endpoint, an executions query and L2 order book and candlestick endpoints complete it. The order book keeps a buy book and a sell book that map each price to a price level, whose orders sit in a doubly-linked list in arrival order, plus a map from order ID to order. Placing appends at the tail, matching removes from the head, and a cancel finds the order through the map and unlinks it, all in O(1).',
      keywords: [
        ['post /v1/order', 'post'],
        ['price level', 'price levels'],
        ['doubly-linked list', 'doubly linked'],
        ['order map', 'map'],
        ['o(1)', 'constant time'],
        ['cancel', 'canceling'],
      ],
    },
    {
      q: 'Walk through the life of an order from the client to a matched trade, and the flows that run off the critical path.',
      sample:
        'The client places an order in the broker’s app, the broker sends it to the client gateway, which authenticates, validates, rate-limits and normalizes it, and the order manager runs risk checks and checks the wallet. The sequencer stamps it with a sequence ID and the matching engine matches it against the order book, emitting two executions, one per side, which are sequenced too and return to the client. Off the critical path, the market data publisher builds order books and candlesticks for the data service, and the reporter writes orders and executions to a database.',
      keywords: [
        ['client gateway', 'gateway'],
        ['order manager', 'risk check'],
        ['sequencer', 'sequence id'],
        ['matching engine', 'order book'],
        ['two executions', 'executions', 'fills'],
        ['market data publisher', 'reporter'],
      ],
    },
    {
      q: 'How do you cut the critical path from tens of milliseconds to microseconds, and how does event sourcing keep matching deterministic?',
      sample:
        'Keep only the gateway, order manager, sequencer and matching engine on the path, even moving logging off it, and run them on one server so no message crosses the network. Each component is a single-threaded application loop pinned to a CPU core, with no context switches or locks, and they talk through an mmap message bus over /dev/shm in under a microsecond. Every event goes into an mmap event store, stamped by a single sequencer, so replaying the same events in the same order always reproduces the same matches.',
      keywords: [
        ['one server', 'single server'],
        ['pinned', 'cpu core'],
        ['application loop', 'single-threaded'],
        ['mmap', 'shared memory'],
        ['sequencer', 'sequence'],
        ['replay', 'deterministic'],
      ],
    },
    {
      q: 'How does the exchange survive a matching engine crash or the loss of a whole server, and what does that cost?',
      sample:
        'A warm matching engine processes the same events as the hot one but publishes nothing, so when the hot one fails it takes over at once, and a restarted engine rebuilds its state from the event store. Across data centers, a five-node Raft cluster replicates the event store, needs three votes to commit and elects a new leader when heartbeats stop, giving a recovery time of seconds and near-zero data loss. The costs are majority replication on the commit path, false alarms that cause needless failovers, and bugs that can kill the backup too, so failover starts out manual.',
      keywords: [
        ['warm', 'hot-warm'],
        ['event store', 'replay'],
        ['raft', 'leader election'],
        ['majority', 'three votes', '3 votes'],
        ['recovery time', 'rto', 'seconds'],
        ['false alarm', 'bug'],
      ],
    },
  ],
  summary:
    'I would put only the gateway, order manager, sequencer and matching engine on the critical path. At 1 B orders a day that is ~43,000 orders/s and ~215,000/s at the open and close, a few microseconds per order for a single-threaded loop. The gateway authenticates, validates, rate-limits and normalizes; the order manager runs risk checks and holds wallet funds; the sequencer stamps consecutive IDs; and the matching engine keeps per-symbol order books of doubly-linked FIFO price levels with an order map, so add, match and cancel are O(1). The components share one server as loops pinned to CPU cores, talking over an mmap bus, and an mmap event store with a single sequencer makes matching deterministic and replayable. A warm engine mirrors the hot one, Raft replicates the store across data centers for second-level recovery, and market data is rebuilt from executions and multicast to all subscribers at once.',
};
