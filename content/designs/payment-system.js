/** Design the payment backend of an e-commerce site (Xu Vol. 2 ch. 11, DDIA ch. 12, Acing ch. 3). */
export const guided = {
  id: 'payment-system',
  title: 'Design a Payment System',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['pay-in and pay-out', 'PSP integration', 'double-entry ledger', 'idempotency key', 'reconciliation'],
  concepts: [
    'acid-transactions',
    'idempotency',
    'delivery-semantics',
    'retries-backoff',
    'dead-letter-queue',
    'reconciliation-auditing',
    'webhooks',
    'queue-pubsub-log',
    'replication-lag',
    'encryption-privacy',
  ],
  refs: [
    { src: 'xu2', ch: 11 },
    { src: 'ddia', ch: 12, sec: 'The End-to-End Argument for Databases' },
    { src: 'ddia', ch: 12, sec: 'Timeliness and Integrity' },
    { src: 'acing', ch: 3, sec: '3.3' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'What it is (Xu’s scope): the payment backend of an e-commerce site like Amazon, handling all money movement when a customer places an order. It is neither a digital wallet like Apple Pay nor a processor like Stripe.',
        'Methods and processing: credit cards are the example, though PayPal and bank cards matter in real life. Third-party processors such as Stripe, Braintree or Square process the cards, and because of the security and compliance burden we never store card numbers ourselves.',
        'Scale and money: 1 million transactions a day; the site is global, but the interview assumes a single currency.',
        'Two flows: pay-in collects money from buyers on behalf of sellers, and pay-out sends sellers their money, which a site like Amazon does monthly.',
        'Reconciliation is a requirement: the system talks to internal services (accounting, analytics) and external payment service providers (PSPs), and a failure anywhere can leave their states disagreeing, so mismatches must be found and fixed.',
        'Out of scope: currency exchange, regional methods such as cash, and Apple Pay or Google Pay integration, which Xu leaves as follow-ups; the digital-wallet design covers stored balances.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Reliability and fault tolerance: failed payments must be handled carefully, because a small slip can lose significant revenue and users’ trust (Xu).',
        'Reconciliation: an asynchronous process verifies that payment information agrees across internal systems (payment, accounting) and external ones (PSPs) (Xu).',
        'Exactly-once effect: a double charge is one of the most serious failures a payment system can have (Xu), and a payment that silently vanishes is as bad, so every payment order must take effect exactly once.',
        'Long-running states: most payments finish in seconds, but a manual risk review or a 3D Secure check can stretch one to hours or days, so pending is a normal state, not an error (Xu).',
        'Integrity over timeliness (DDIA ch. 12): a card statement may lag a day, because banks reconcile and settle asynchronously, but money must never be lost or counted twice.',
        'Security and compliance: card data stays out of our systems (PCI DSS), and every payment passes an anti-money-laundering risk check first (Xu).',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Throughput (Xu): 1 M transactions a day ÷ 10^5 s ≈ 10 TPS. Xu rounds the day to 10^5 s; with 86,400 s it is ~11.6 TPS. Either way one relational database handles it.',
        'Peak: assume 5× the average during a sale, ~60 TPS, still small. The interview is about handling each transaction correctly, not about throughput (Xu).',
        'Payment orders (assumption: 2 sellers per checkout on average): 2 M orders a day ÷ 86,400 s ≈ 23/s, each with a PSP call, a webhook callback, a wallet update and two ledger entries.',
        'Ledger: 2 M orders × 2 entries = 4 M entries a day, ~1.5 B a year. At ~200 bytes an entry (assumption) that is ~800 MB a day, ~290 GB a year, kept for good because it is the financial record.',
        'Payment tables (assumption: ~1 KB per payment event, ~500 bytes per order): 1 M × 1 KB + 2 M × 500 B = 2 GB a day, ~730 GB a year, so old rows are archived rather than sharded.',
        'Reconciliation (our arithmetic): each PSP’s nightly settlement file lists every transaction of the day, ~2 M lines a night to match against the ledger.',
      ],
    },
    {
      name: 'API',
      points: [
        'POST /v1/payments executes one payment event (Xu): { buyer_info, checkout_id, credit_card_info, payment_orders[] }. checkout_id is globally unique per checkout, and credit_card_info is encrypted card data or a payment token, in a PSP-specific format.',
        'Each payment order: { seller_account, amount, currency, payment_order_id }. The seller account receives the money, the currency is an ISO 4217 code, and payment_order_id is globally unique; the PSP uses it as its deduplication ID, the idempotency key.',
        'Amounts travel and are stored as strings, not doubles: protocols, software and hardware serialize floats with different precision, which causes rounding errors, and values range from ~5 × 10^14 yen (Japan’s GDP in 2020) to 10^-8 bitcoin (a satoshi). Parse them only to display or calculate (Xu).',
        'GET /v1/payments/{id} returns the execution status of one payment order by payment_order_id (Xu); the shape mirrors well-known PSP APIs such as Stripe’s.',
        'Idempotency (Xu): the client sends an idempotency-key header, a UUID that expires after a while; on an e-commerce site it is usually the shopping cart’s ID just before checkout. A repeat returns the first request’s latest status, and concurrent duplicates get 429 Too Many Requests.',
        'Webhook (Xu): a URL registered with the PSP at setup, for example POST /v1/psp/webhook (our path), through which the PSP reports each payment’s final status asynchronously.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Store choice (Xu): performance matters less than proven stability (years of use at big financial firms), rich monitoring and investigation tools, and a mature market of experienced DBAs, so Xu prefers a traditional relational database with ACID transactions over NoSQL or NewSQL.',
        'payment_event (checkout_id PK, buyer_info, seller_info, credit_card_info, is_payment_done): one row per checkout.',
        'payment_order (payment_order_id PK, seller_account, amount, currency, checkout_id FK, payment_order_status, wallet_updated, ledger_updated), plus the PSP token, which Xu’s flow stores before the payment page opens. Xu’s table lists buyer_account here, but the event already holds the buyer and the wallet update needs the seller, as in the API’s order, so we store seller_account (our correction).',
        'payment_order_status (Xu): NOT_STARTED, then EXECUTING when the order goes to the payment executor, then SUCCESS or FAILED from the executor’s response. After SUCCESS the wallet is updated (wallet_updated = TRUE), then the ledger (ledger_updated = TRUE); when every order of a checkout succeeds, is_payment_done becomes TRUE.',
        'A scheduled job watches in-flight payment orders and alerts when one does not finish within a threshold, so engineers can investigate (Xu).',
        'Pay-in needs only the buyer’s card details: the money lands in the site’s own bank account, and the seller’s bank details matter only at pay-out (Xu).',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Payment service: accepts payment events and coordinates the flow. It first runs a risk check for anti-money-laundering and counter-terrorist-financing rules (AML/CFT), usually through a specialized third-party provider, and processes only payments that pass (Xu).',
        'Payment executor: executes one payment order through a PSP, which moves the money, here out of the buyer’s card account; card schemes such as Visa and MasterCard process the card operations (Xu).',
        'Wallet: the merchant’s account balance, and possibly how much a user has paid in total. Ledger: the financial record of every transaction, used for revenue reporting and forecasting (Xu).',
        'Pay-in flow (Xu): (1) “place order” sends a payment event; (2) the payment service stores it; (3) it calls the executor once per payment order, one per seller; (4) the executor stores the order; (5) it calls the PSP; (6–7) on success the payment service updates the seller’s balance in the wallet; (8–9) then it calls the ledger, which appends the entries.',
        'Pay-out flow (Xu): the same components, but once the pay-out condition is met, such as delivery, a third-party pay-out provider such as Tipalti moves money from the site’s bank account to the seller’s, under its own bookkeeping and regulatory rules. Until then the site is only the custodian of the sellers’ money.',
      ],
      diagram: `Buyer ──(1) place order──► Payment service ──risk check──► risk provider
                               │ (2) store payment event ──► Payment DB
                               │ (3) one call per payment order
                               ▼
                         Payment executor ──(4) store order──► Payment DB
                               │ (5) charge the card
                               ▼
                    PSP (Stripe, Adyen, PayPal) ──► card schemes (Visa)
                               │ result, later confirmed by webhook
                               ▼
             Payment service ──(6)──► Wallet ──(7)──► Wallet DB
             Payment service ──(8)──► Ledger ──(9)──► Ledger DB

Pay-out: site bank account ──► pay-out provider ──► seller bank account`,
    },
    {
      name: 'The double-entry ledger',
      points: [
        'Double-entry principle (Xu): every transaction is recorded in two ledger accounts with the same amount, one debited and one credited. When a buyer pays a seller $1, the buyer’s account is debited $1 and the seller’s credited $1.',
        'All entries must sum to zero: a cent lost means someone else gained a cent. That gives end-to-end traceability and makes any imbalance a detectable bug rather than silent drift (Xu).',
        'Append-only: Xu points to Square’s immutable double-entry accounting database. A correction is a new reversing entry, never an edit, so history stays auditable (the reversing-entry rule is general accounting practice, not in the books).',
        'Post idempotently: write both entries in one transaction together with a row whose unique key is the payment_order_id, as in DDIA’s money-transfer example with a unique request_id, so a retried posting fails the constraint instead of counting twice.',
        'Ledger and wallet hold related views: the wallet keeps the running merchant balance, the ledger the entries that explain it, and reconciliation checks that the two agree (Xu).',
        'Decision: an immutable double-entry ledger as the financial record. Cost: storage grows forever (~290 GB a year here), mistakes stay visible as reversals, and balances are sums, so the wallet’s cached balance needs reconciling against them.',
      ],
    },
    {
      name: 'Deep dive: PSP integration and the hosted payment page',
      points: [
        'Direct connections to banks or card schemes skip the PSP, but they are rare and specialized, reserved for companies large enough to justify them; everyone else integrates a PSP (Xu).',
        'Option 1, API integration: the company builds its own payment pages and collects and stores card data, and the PSP connects to the banks. Option 2, a hosted payment page: the PSP collects and stores the card details; most companies choose this because of complex regulation and security concerns (Xu).',
        'Registration (Xu, steps 1–4): at checkout the payment service registers the payment with the PSP: amount, currency, request expiry, redirect URL, and a nonce (a UUID, usually the payment_order_id) so the order is registered exactly once. The PSP returns a token for that registration, and the service stores it before the page is shown.',
        'Payment (steps 5–8): the client shows the PSP’s page (Stripe’s JavaScript on the web, the PSP’s SDK on mobile), which uses the token to fetch the amount. The user types the card details there, so they never reach our system; the PSP processes the payment and redirects the browser to the redirect URL with the status appended.',
        'Webhook (step 9): separately and asynchronously, the PSP calls the payment system’s webhook with the result, and the service updates payment_order_status. The redirect only shows the user a page; the webhook updates our records. Any of the nine steps can fail, which is why reconciliation exists (Xu).',
        'Decision: a hosted payment page, so we never store card numbers and leave most of the PCI DSS scope with the PSP. Cost: less control over the payment UI, a hard dependency on the PSP, and results that arrive asynchronously, so pending is a normal state.',
      ],
    },
    {
      name: 'Deep dive: reconciliation',
      points: [
        'Why: with asynchronous communication nothing guarantees that a message arrives or a response comes back, and PSPs and banks prefer asynchronous communication. Reconciliation, periodically comparing the states of related services, is the last line of defense (Xu).',
        'External: every night the PSP or bank sends a settlement file with the account balance and every transaction on the account that day; the reconciliation system parses it and compares each line with the ledger (Xu).',
        'Internal: the same comparison catches drift between our own services, for example a ledger and a wallet that disagree (Xu).',
        'Mismatches (Xu): (1) classifiable and cheap to automate, so a program classifies and adjusts them; (2) classifiable but too costly to automate, so they are queued for the finance team to fix by hand; (3) unclassifiable, so they go to a special queue for the finance team to investigate.',
        'Why reconcile with an idempotent PSP: Xu’s rule is never to assume the external system is always right. DDIA frames it as integrity: money charged but never paid to the merchant is corruption that waiting will not fix, so it has to be detected and repaired.',
        'Decision: nightly reconciliation against settlement files plus internal ledger-to-wallet checks, with automated fixes for known classes. Cost: a mismatch can go unnoticed for up to a day, and the unclassifiable tail needs finance staff.',
      ],
    },
    {
      name: 'Deep dive: slow payments and service communication',
      points: [
        'Some payments stall for hours or days (Xu): the PSP flags one as high risk and a human reviews it, or the card requires 3D Secure, which asks the cardholder for extra verification.',
        'With a hosted page the PSP handles them: it returns a pending status, which our client shows along with a page to check on the payment later, and it tracks the payment and reports the final status through the webhook. The payment service then updates its records and the order ships. Some PSPs instead expect us to poll for pending payments (Xu).',
        'Synchronous calls (HTTP) suit small systems but chain every service into one long request: one slow service slows everything, a failed PSP leaves the client without a response, the sender must know each recipient, and without a queue a traffic spike cannot be absorbed (Xu).',
        'Asynchronous, single receiver: a shared message queue where each message is processed by one service, then removed. Multiple receivers: Kafka keeps messages after they are consumed, so one payment event can drive the payment system, analytics, billing and push notifications (Xu).',
        'Decision (Xu): asynchronous messaging, because a large payment system has complex business logic and many third-party dependencies. Cost: it trades design simplicity and consistency for scalability and failure resilience, so every consumer must tolerate duplicates and late messages.',
      ],
    },
    {
      name: 'Deep dive: exactly-once charging',
      points: [
        'Xu splits exactly-once into two guarantees: at-least-once, from retrying, and at-most-once, from an idempotency check.',
        'Retry gives at-least-once: in Xu’s example a $10 payment fails three times on a poor network and succeeds on the fourth attempt. But retries cause double payments in two scenarios: the user clicks “pay” twice on a hosted page, or the PSP charges the card and its response is lost, so the user or the client tries again.',
        'Scenario 1 (Xu): the idempotency key, usually the cart ID, is the primary key of the table the payment system inserts into. A successful insert means a new request; a duplicate-key failure means a repeat, which is not processed and gets the earlier request’s status. DDIA adds that a unique constraint holds even at weak isolation levels, where a check-then-insert would not.',
        'Scenario 2 (Xu): the order was registered with the PSP under a nonce, its payment_order_id, and the PSP’s token maps one-to-one to that nonce. A second click resends the same token, and the PSP, which uses the token as its idempotency key, recognizes the double payment and returns the earlier result.',
        'Why the key must travel end to end (DDIA): TCP drops duplicate packets only within one connection, and a database transaction cannot tell that a resubmitted POST is a repeat. Only an operation ID created at the client and checked under a unique constraint where the effect happens suppresses the duplicate; that is why “exactly-once” really means effectively-once.',
        'Decision: an idempotency key at each hop, the cart ID from client to us and the payment_order_id from us to the PSP, with every retry reusing them. Cost: keys stored with an expiry and checked on every request, and an attempt whose outcome is unknown must be settled by asking the PSP, never by charging again.',
      ],
    },
    {
      name: 'Consistency across services and replicas',
      points: [
        'State lives in five places (Xu): the payment service (nonce, token, order, status), the ledger (accounting data), the wallet (merchant balances), the PSP (execution status) and database replicas. Any call between them can fail.',
        'Between internal services: exactly-once processing, so each payment order’s wallet update and ledger posting happen once, keyed by payment_order_id (Xu).',
        'With the PSP: reuse the same idempotency key on every retry, and reconcile anyway (Xu).',
        'Across replicas, replication lag lets a replica serve stale payment state. Xu’s options: serve reads and writes from the primary only, which is simple but leaves replicas idle, or keep replicas in sync with consensus (Paxos, Raft) or a consensus-based database such as YugabyteDB or CockroachDB.',
        'Decision: primary-only reads for payment state, which 10 TPS makes affordable, with replicas on standby for failover. Cost: idle replica capacity, and failing over to an asynchronous replica can lose the latest writes, which reconciliation and the idempotency keys must then repair (our addition).',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Track state (Xu): every payment order has a definitive state at each stage, persisted in an append-only table, so after any failure we know whether to retry or refund.',
        'Retry queue and dead-letter queue (Xu, figure 11.10): a retryable failure, such as a transient error, goes to a retry queue; a non-retryable one, such as invalid input, is stored in the database. A message that fails again returns to the retry queue until a retry threshold, then lands in the dead-letter queue for investigation. Uber builds this on Kafka.',
        'Retry strategies (Xu): immediate, fixed intervals, incremental intervals, exponential backoff (1 s, 2 s, 4 s) or cancel. Use exponential backoff when the problem will not clear quickly, since aggressive retries waste resources and can overload the service, and answer with an error code and a Retry-After header. Acing adds jitter so clients do not retry in lockstep.',
        'PSP timeout or outage: a charge that timed out stays EXECUTING, never FAILED on a guess. Its status comes from the webhook, from querying the PSP with the stored token, or from reconciliation, and every retry reuses the same payment_order_id (Xu’s mechanisms, our handling).',
        'Payment service crash mid-flow: the status plus the wallet_updated and ledger_updated flags show the next step, so a restarted worker resumes there, and the scheduled job alerts on orders in flight too long (Xu).',
        'Wallet or ledger update fails: Xu assumes wallet updates always succeed. In practice, retry with payment_order_id as the deduplication key, and let reconciliation catch a ledger and wallet that disagree (our addition).',
      ],
    },
    {
      name: 'Payment security',
      points: [
        'In transit (Xu’s security table): HTTPS against eavesdropping on requests and responses, and SSL with certificate pinning against man-in-the-middle attacks.',
        'At rest: encryption with integrity monitoring against data tampering, and database replication across regions plus snapshots against data loss.',
        'Card theft: tokenization, storing and charging with tokens instead of real card numbers. With the hosted page, card numbers never enter our systems, which keeps most of PCI DSS, the security standard for organizations that handle branded credit cards, with the PSP.',
        'Denial of service: rate limiting and a firewall against DDoS attacks.',
        'Fraud: address verification, card verification value (CVV) checks and user-behavior analysis, on top of the AML/CFT risk check that runs before any payment (Xu).',
        'Webhooks: verify the PSP’s signature on every callback before trusting its status (general practice, not in the books).',
      ],
    },
    {
      name: 'Observability',
      points: [
        'Acceptance rate per payment method and PSP, the dashboard question Xu gives as an example; a drop for one method or provider usually means an integration or provider problem.',
        'Payment orders in flight longer than the threshold (Xu’s scheduled job), split into stuck EXECUTING and pending, per PSP.',
        'Retry-queue depth and age, and dead-letter arrivals, which should be near zero; page on a spike.',
        'Reconciliation: mismatches per category and how long manual ones stay open. A ledger whose entries do not sum to zero pages someone immediately.',
        'Duplicate requests caught by idempotency keys, 429s, webhook delay, and PSP latency and error rates (our list).',
        'Debugging tools (Xu): “why did this payment fail?” is a common question, so staff need a view of a payment’s status history, the servers that processed it and the PSP’s records.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: a relational database for payment events and orders; hosted PSP payment pages so card numbers never enter our systems; an immutable double-entry ledger plus a wallet; idempotency keys end to end (the cart ID to us, the payment_order_id nonce and token to the PSP); asynchronous messaging with a retry queue and a dead-letter queue; nightly reconciliation against settlement files.',
        'Tradeoffs accepted: pending states that can last hours, asynchronous consistency between services, up to a day before reconciliation catches a mismatch, idle replicas from primary-only reads, and manual finance work for unclassifiable mismatches.',
        'Next steps (Xu’s list): currency exchange, region-specific payment methods including cash, which Uber and Airbnb have written about, Google Pay and Apple Pay integration, and dashboards with alerting for on-call engineers.',
      ],
    },
  ],
  summary:
    'A payment backend for an e-commerce site processing 1 M transactions a day handles only ~10 TPS (Xu divides by 10^5 s; 86,400 s gives 11.6), so the problem is correctness, not throughput. On “place order” the payment service runs a risk check and stores a payment event (checkout_id) holding one payment order per seller (payment_order_id); the payment executor charges each order through a PSP, then the wallet updates the seller’s balance and the ledger appends double-entry records that must sum to zero. A PSP-hosted payment page collects the card details, so card numbers never touch our systems: we register the order with a nonce, store the PSP’s token and learn the result through a webhook, with pending as a normal state for 3D Secure or manual review. Exactly-once is retries (at-least-once) plus idempotency (at-most-once): the cart ID as an idempotency key under a primary-key constraint, and the payment_order_id nonce and token at the PSP, an operation ID carried end to end as DDIA argues. Retryable failures go to a retry queue with backoff and repeated failures to a dead-letter queue, services talk asynchronously through Kafka, and every night reconciliation compares the PSP’s settlement file with the ledger, auto-fixing known mismatches and routing the rest to finance.',
};

export const practice = {
  prompt:
    'Design the payment backend for an e-commerce site like Amazon. It processes 1 million transactions a day through external payment service providers, pays sellers out, and must reconcile with the providers.',
  stages: [
    {
      q: 'What do you clarify before designing the payment system?',
      sample:
        'That it is the payment backend of an e-commerce site like Amazon, with credit cards as the example, processed through third-party PSPs such as Stripe or Braintree. We never store card numbers ourselves. The site is global but uses one currency here, at 1 million transactions a day. Both pay-in from buyers and pay-out to sellers are in scope, and reconciliation with the PSPs is a requirement.',
      keywords: [
        ['pay-in', 'pay in'],
        ['pay-out', 'pay out', 'payout'],
        ['psp', 'payment service provider', 'stripe'],
        ['card numbers', 'card data', 'store', 'stored'],
        ['1 million', 'transactions'],
        ['reconciliation', 'reconcile', 'reconciled'],
      ],
    },
    {
      q: 'Estimate the throughput and say what it tells you about where the design effort goes.',
      sample:
        '1 million transactions a day divided by about 10^5 seconds is about 10 transactions per second, or 11.6 with 86,400 seconds. Even at several times that at peak, one relational database handles it, so the hard part is correctness: no double charges, no lost payments and consistent state across services, rather than throughput. Storage is modest too, about 2 GB a day across payment events and orders.',
      keywords: [
        ['10 tps', '10 transactions', 'per second'],
        ['10^5', '86,400', 'seconds'],
        ['correctness', 'correct'],
        ['double charges', 'double charge', 'duplicate'],
        ['throughput'],
      ],
    },
    {
      q: 'Describe the payment API and the tables behind it.',
      sample:
        'POST /v1/payments takes a checkout_id, buyer info, card info as a PSP token and a list of payment orders, each with a seller account, an amount as a string, an ISO 4217 currency and a globally unique payment_order_id; GET /v1/payments/{id} returns one order’s status, and the request carries an idempotency key. The tables are payment_event keyed by checkout_id and payment_order keyed by payment_order_id, whose status moves from NOT_STARTED to EXECUTING to SUCCESS or FAILED, with wallet_updated and ledger_updated flags. I would use a relational database for its ACID transactions and proven stability.',
      keywords: [
        ['payment_order_id', 'payment order'],
        ['checkout_id', 'payment_event', 'payment event'],
        ['idempotency key', 'idempotency'],
        ['string', 'not double'],
        ['executing', 'status'],
        ['relational', 'acid'],
      ],
    },
    {
      q: 'Walk through the pay-in flow from “place order” to the ledger, and how pay-out differs.',
      sample:
        'The click creates a payment event that the payment service stores after a risk check. For each payment order the payment executor stores the order and calls the PSP, which charges the card through the card schemes. On success the payment service updates the seller’s balance in the wallet, then appends debit and credit entries to the ledger, and when every order under the checkout succeeds, is_payment_done becomes true. Pay-out later moves money from the site’s bank account to sellers through a pay-out provider such as Tipalti.',
      keywords: [
        'payment service',
        ['payment executor', 'executor'],
        ['psp', 'payment service provider'],
        'wallet',
        'ledger',
        ['pay-out', 'payout', 'tipalti'],
      ],
    },
    {
      q: 'A customer clicks pay twice, and separately the PSP charges a card but its response is lost. How do you guarantee each payment is charged exactly once?',
      sample:
        'Exactly-once is at-least-once through retries plus at-most-once through idempotency. The client sends an idempotency key, usually the cart ID, and the payment system inserts it as a primary key: a duplicate insert fails, so the second click gets the first request’s status, and concurrent duplicates get a 429. For the lost PSP response, the order was registered with the PSP under a nonce, its payment_order_id, so the retry reuses the same token, which the PSP treats as its idempotency key and answers with the earlier result. The ID has to travel end to end, from the client to the database and on to the PSP.',
      keywords: [
        ['at-least-once', 'at least once', 'retry'],
        ['at-most-once', 'at most once'],
        ['idempotency key', 'idempotency'],
        ['primary key', 'unique'],
        ['nonce', 'token'],
        ['end to end', 'end-to-end'],
      ],
    },
    {
      q: 'How do you handle failed, slow and mismatched payments?',
      sample:
        'Every payment order keeps a definitive state, so after a failure we know whether to retry or refund. Retryable errors go to a retry queue with exponential backoff; past a threshold the message lands in a dead-letter queue for investigation, and non-retryable errors are recorded. Slow payments, such as 3D Secure or manual review, stay pending until the PSP’s webhook, or our polling, reports the result. Every night reconciliation compares the PSP’s settlement file with the ledger, and mismatches are fixed automatically, queued for the finance team, or investigated when they cannot be classified.',
      keywords: [
        ['retry queue', 'retry', 'retried'],
        ['dead letter', 'dead-letter', 'dlq'],
        ['backoff', 'back off', 'exponential'],
        ['pending', 'webhook'],
        ['settlement file', 'settlement'],
        ['reconciliation', 'reconcile', 'reconciled'],
      ],
    },
  ],
  summary:
    'At 1 million transactions a day the load is only ~10 TPS, so I would focus on correctness. The payment service runs a risk check, stores a payment event keyed by checkout_id with one payment order per seller, and the payment executor charges each order through a PSP; on success the wallet updates the seller’s balance and an immutable double-entry ledger records debits and credits that sum to zero, all in a relational database. A PSP-hosted payment page keeps card numbers out of our systems: we register each order with a nonce, store the PSP’s token and take the final status from a webhook, treating pending as normal. Exactly-once is retries plus idempotency, with the cart ID as the idempotency key under a primary-key constraint and the payment_order_id as the PSP’s key, carried end to end. Failures go to a retry queue with exponential backoff and then a dead-letter queue, services communicate asynchronously through Kafka, and nightly reconciliation compares settlement files with the ledger.',
};
