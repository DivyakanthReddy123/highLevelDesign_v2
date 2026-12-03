/** Design Digital Wallet. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'digital-wallet',
  title: 'Design Digital Wallet',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['wallet', 'ledger', 'transactions', 'idempotency', 'reconciliation'],
  concepts: [],
  refs: [
    { text: 'Alex Xu Vol.2: Digital Wallet' },
    { text: 'DDIA Ch.7: Transactions' },
    { text: 'Acing SDI Ch.5: Distributed transactions' },
  ],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a wallet that lets users hold balances and transfer money.',
        'Clarify whether real money, multi-currency, bank integration, fraud, chargebacks, and regulatory reporting are in scope.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Create wallets, view balance, deposit, withdraw, transfer between users, list transactions, and support reconciliation/audit.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Correctness over availability for money movement, exactly-once user-visible effect, auditability, idempotent APIs, strong consistency for ledger writes, high security, and disaster recovery.',
      ],
    },
    {
      name: 'Core principle',
      points: [
        'Use an append-only ledger as source of truth.',
        'Do not update balance blindly without immutable transaction entries.',
        'Balances can be derived or maintained with transactional updates.',
      ],
    },
    {
      name: 'API design',
      points: [
        'POST /transfers with from_wallet, to_wallet, amount, currency, idempotency_key.',
        'GET /wallets/{id}/balance.',
        'GET /wallets/{id}/transactions.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Wallet(id, user_id, currency, status).',
        'LedgerEntry(id, transaction_id, wallet_id, direction, amount, balance_after, created_at).',
        'Transaction(id, idempotency_key, status, type).',
      ],
    },
    {
      name: 'Transfer flow',
      points: [
        'Validate idempotency key, start DB transaction, check wallet status and sufficient funds, insert debit and credit ledger entries, update balances or materialized balance table, commit, publish event after commit using outbox.',
      ],
    },
    {
      name: 'Concurrency control',
      points: [
        'Use database transactions, row locks or serializable isolation for wallet rows, unique idempotency keys, and monotonically ordered ledger entries.',
      ],
    },
    {
      name: 'Reliability and audit',
      points: [
        'Use reconciliation jobs to compare ledger totals, provider settlements, and derived balances.',
        'Keep immutable audit logs.',
        'Alerts fire if debits and credits do not balance.',
      ],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Strong consistency reduces availability during DB issues but is usually required for money.',
        'Async workflows are useful around external providers, but internal ledger commit must be carefully transactional.',
      ],
    },
    {
      name: '60-second summary',
      points: [
        'I would design wallet around an append-only double-entry ledger.',
        'Transfers use idempotent APIs and a database transaction to write debit and credit entries atomically, update derived balances, and publish events through an outbox.',
        'I would add row-level concurrency control, reconciliation, audit logs, and strict security.',
      ],
    },
  ],
  summary:
    'Wallet design is a correctness-first system. The interview should focus on ledger source of truth, idempotency, transaction boundaries, concurrency control, and reconciliation.',
};

export const practice = {
  prompt: 'Design a digital wallet that supports balances and transfers between users.',
  stages: [
    {
      q: 'What is the most important design principle?',
      sample:
        'Use an append-only ledger as the source of truth. Money movement should be represented by immutable debit and credit entries, not just mutable balance updates.',
      keywords: ['append-only ledger', 'source of truth', 'debit', 'credit', 'immutable'],
    },
    {
      q: 'How would a transfer work?',
      sample:
        'Validate idempotency key, lock/check source wallet, create debit and credit ledger entries in one database transaction, update derived balances, commit, and publish event via outbox.',
      keywords: ['idempotency', 'lock', 'ledger entries', 'transaction', 'outbox'],
    },
    {
      q: 'How do you handle concurrency?',
      sample: 'Use row locks or serializable isolation on wallet rows, unique idempotency keys, and reject stale or duplicate requests.',
      keywords: ['row locks', 'serializable', 'idempotency', 'duplicate'],
    },
    {
      q: 'How do you verify correctness?',
      sample:
        'Run reconciliation comparing ledger totals, wallet balances, provider settlement files, and downstream events. Alert on mismatches and repair through controlled adjustment entries.',
      keywords: ['reconciliation', 'ledger totals', 'settlement', 'mismatches', 'adjustment'],
    },
  ],
  summary:
    'Use an append-only ledger as the source of truth. Money movement should be represented by immutable debit and credit entries, not just mutable balance updates. Validate idempotency key, lock/check source wallet, create debit and credit ledger entries in one database transaction, update derived balances, commit, and publish event via outbox. Use row locks or serializable isolation on wallet rows, unique idempotency keys, and reject stale or duplicate requests. Run reconciliation comparing ledger totals, wallet balances, provider settlement files, and downstream events. Alert on mismatches and repair through controlled adjustment entries.',
};
