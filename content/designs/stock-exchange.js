/** Design Stock Exchange / Order Matching. Migrated from v1; pending v2 rewrite. */
export const guided = {
  id: 'stock-exchange',
  title: 'Design Stock Exchange / Order Matching',
  category: 'money-booking',
  difficulty: 'hard',
  tags: ['orders', 'matching', 'latency', 'ledger', 'market-data'],
  concepts: [],
  refs: [{ text: 'Alex Xu Vol.2: Stock Exchange' }, { text: 'DDIA Ch.9: Consistency and Consensus' }],
  steps: [
    {
      name: 'Problem understanding',
      points: [
        'Design a simplified exchange that accepts buy/sell orders, matches them, publishes trades, and exposes market data.',
        'Clarify asset types, order types, latency, fairness, and regulatory/audit scope.',
      ],
    },
    {
      name: 'Functional requirements',
      points: [
        'Submit/cancel orders, maintain order books per symbol, match compatible orders by price-time priority, publish trades, update balances/positions, and provide market data feed.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Very low latency, deterministic matching, strict ordering per symbol, durability, auditability, fairness, and high availability without double execution.',
      ],
    },
    {
      name: 'Core architecture',
      points: [
        'Route orders by symbol to a single matching engine partition.',
        'The matching engine owns the order book for that symbol, appends events to a durable log, emits trades, and updates downstream ledger/clearing services.',
      ],
    },
    {
      name: 'Data model',
      points: [
        'Order(order_id, user_id, symbol, side, price, quantity, status, timestamp).',
        'Trade(trade_id, buy_order_id, sell_order_id, price, quantity).',
        'OrderBook stores bids and asks in price levels with FIFO queues.',
      ],
    },
    {
      name: 'Ordering and partitioning',
      points: [
        'Use one sequencer or log per symbol/partition to preserve deterministic order.',
        'Hot symbols may need dedicated partitions, but one symbol order book should not be split casually.',
      ],
    },
    {
      name: 'Reliability',
      points: [
        'Persist order events before acknowledgement or use a replicated log.',
        'On restart, rebuild order book from snapshot plus event log.',
        'Use idempotent order IDs.',
      ],
    },
    {
      name: 'Market data',
      points: ['Publish trades and order book updates to a stream.', 'Downstream services build ticker, candlesticks, and public feeds.'],
    },
    {
      name: 'Tradeoffs',
      points: [
        'Single owner per symbol gives deterministic matching but limits per-symbol horizontal scaling.',
        'Replication improves availability but failover must preserve order and avoid duplicate matches.',
      ],
    },
    {
      name: '60-second summary',
      points: [
        'I would partition by symbol and route each symbol to one matching engine that maintains the order book and applies price-time priority deterministically.',
        'Orders are appended to a durable log, matched, emitted as trades, and downstream ledger and market data services consume events.',
        'I would focus on ordering, durability, idempotency, replay, and safe failover.',
      ],
    },
  ],
  summary:
    'Exchange design is about deterministic ordering and correctness. Keep matching single-owner per symbol, durable, replayable, and carefully audited.',
};

export const practice = {
  prompt: 'Design a simplified stock exchange order matching system.',
  stages: [
    {
      q: 'What is the core correctness requirement?',
      sample:
        'Orders for the same symbol must be processed in deterministic order, usually price-time priority, without duplicate matches or lost orders.',
      keywords: ['same symbol', 'deterministic', 'price-time', 'duplicate', 'lost orders'],
    },
    {
      q: 'How would you partition the system?',
      sample:
        'Route orders by symbol to a matching engine partition that owns that symbol order book. Hot symbols may receive dedicated resources.',
      keywords: ['symbol', 'matching engine', 'partition', 'order book', 'hot symbols'],
    },
    {
      q: 'How do you recover after failure?',
      sample:
        'Persist order events to a durable log, snapshot order books, and replay log entries from the last snapshot to rebuild state.',
      keywords: ['durable log', 'snapshot', 'replay', 'rebuild'],
    },
    {
      q: 'What would you publish downstream?',
      sample: 'Publish trade events, order book updates, ticker/candlestick data, and ledger/clearing events to downstream services.',
      keywords: ['trade events', 'order book updates', 'ticker', 'ledger', 'clearing'],
    },
  ],
  summary:
    'Orders for the same symbol must be processed in deterministic order, usually price-time priority, without duplicate matches or lost orders. Route orders by symbol to a matching engine partition that owns that symbol order book. Hot symbols may receive dedicated resources. Persist order events to a durable log, snapshot order books, and replay log entries from the last snapshot to rebuild state. Publish trade events, order book updates, ticker/candlestick data, and ledger/clearing events to downstream services.',
};
