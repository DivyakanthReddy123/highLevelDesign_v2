/** Design Payment System. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'payment-system',
  title: 'Design Payment System',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['payments', 'ledger', 'idempotency', 'reconciliation', 'transactions'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.2: Payment System' },
    { text: 'Acing SDI Ch.5: Distributed Transactions' },
    { text: 'DDIA Ch.7: Transactions' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a payment flow that lets users pay merchants/orders through external payment providers while preventing double charge, lost payment state, and inconsistent order status.',
      ],
    },
    {
      name: 'Clarifying questions',
      points: [
        'Ask payment methods, single vs multi-currency, refund support, provider integration, consistency expectations, compliance boundaries, payment volume, and whether wallet/ledger is in scope.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Create payment intent, confirm payment, call provider, handle provider callback/webhook, update order status, support retry, refund, and payment status lookup.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Correctness over availability for money movement, idempotency, auditability, durable ledger, secure handling of sensitive data, reconciliation, and clear state transitions.',
      ],
    },
    {
      name: 'Core data model',
      points: [
        'PaymentIntent, PaymentAttempt, LedgerEntry, ProviderEvent, Refund, OrderPaymentState.',
        'Use immutable ledger entries for accounting and append-only audit records for provider events.',
      ],
    },
    {
      name: 'High-level architecture',
      points: [
        'Checkout service creates an order and payment intent.',
        'Payment service owns payment state.',
        'Provider adapter calls Stripe/Adyen/etc. Webhook service consumes provider events.',
        'Ledger service records financial movements.',
      ],
      diagram: `Client → Checkout API → Order Service
                     │
                     ▼
              Payment Service → Provider Adapter → External PSP
                     │                         │
                     ▼                         ▼
                Payment DB/Ledger ← Webhook Service
                     │
                     └─► Outbox/Event Bus → Email / Order Update / Analytics`,
    },
    {
      name: 'Idempotency',
      points: [
        'Require an idempotency key for create/confirm payment.',
        'Store the request key and final result so client retries return the same payment intent instead of creating a second charge.',
      ],
    },
    {
      name: 'State machine',
      points: [
        'Use explicit states: CREATED, REQUIRES_ACTION, PROCESSING, SUCCEEDED, FAILED, CANCELLED, REFUNDED.',
        'Only allow valid transitions and persist every provider callback.',
      ],
    },
    {
      name: 'Transaction and outbox',
      points: [
        'When payment state changes, write the state update and an outbox event in the same DB transaction.',
        'A relay publishes events to update order status and send receipts.',
      ],
    },
    {
      name: 'Reconciliation',
      points: [
        'Because webhooks can be delayed or lost, periodically compare internal payment records with provider reports.',
        'Repair mismatches or trigger manual review/refund flow.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Timeouts to provider should not mean failed payment.',
        'Mark as PROCESSING and rely on webhook or polling.',
        'Duplicate webhooks are deduped by provider_event_id.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Synchronous provider confirmation gives faster UX but can be unreliable under provider slowness.',
        'Async confirmation is safer but needs pending state UI.',
        'Money correctness should fail safely, not degrade casually.',
      ],
    },
    {
      name: 'Final 60-second answer',
      points: [
        'I would build Payment Service around idempotent payment intents, explicit state transitions, immutable ledger entries, provider adapters, webhook handling, outbox events, and reconciliation jobs.',
        'The key is not just calling a provider; it is preventing duplicate charges and repairing mismatches.',
      ],
    },
  ],
  summary:
    'A payment design should emphasize idempotency, ledger correctness, provider callbacks, state machines, outbox events, and reconciliation. The strongest interview answer separates user UX from durable money-state correctness.',
};

export const practice = {
  prompt: 'Design a payment system for checkout with external payment provider integration.',
  stages: [
    {
      q: 'What are the most important requirements?',
      sample:
        'Prevent duplicate charges, maintain auditable payment state, handle provider callbacks, support retries/refunds, and reconcile with provider records.',
      keywords: ['duplicate charges', 'audit', 'callbacks', 'retries', 'reconciliation'],
    },
    {
      q: 'How do you use idempotency?',
      sample:
        'Require idempotency keys for create/confirm payment. Store the key and result so client retries return the same payment intent instead of creating a second charge.',
      keywords: ['idempotency key', 'same result', 'retry', 'payment intent'],
    },
    {
      q: 'How do you handle provider timeout?',
      sample: 'Do not assume failure. Mark the payment as PROCESSING and wait for webhook, poll provider, or reconcile later.',
      keywords: ['timeout', 'processing', 'webhook', 'poll', 'reconcile'],
    },
    {
      q: 'What should the ledger look like?',
      sample:
        'Use immutable append-only ledger entries with references to payment intent, attempt, provider event, amount, currency, and direction.',
      keywords: ['immutable', 'append-only', 'ledger', 'provider event', 'amount'],
    },
    {
      q: 'How do downstream order updates happen safely?',
      sample:
        'Use a transaction to update payment state and write an outbox event, then publish to the broker for order/email/analytics consumers.',
      keywords: ['transaction', 'outbox', 'broker', 'order update'],
    },
  ],
  summary:
    'Prevent duplicate charges, maintain auditable payment state, handle provider callbacks, support retries/refunds, and reconcile with provider records. Require idempotency keys for create/confirm payment. Store the key and result so client retries return the same payment intent instead of creating a second charge. Do not assume failure. Mark the payment as PROCESSING and wait for webhook, poll provider, or reconcile later. Use immutable append-only ledger entries with references to payment intent, attempt, provider event, amount, currency, and direction. Use a transaction to update payment state and write an outbox event, then publish to the broker for order/email/analytics consumers.',
};
