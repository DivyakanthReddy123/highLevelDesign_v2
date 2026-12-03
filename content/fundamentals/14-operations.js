/** Module 14 — Observability & Operations. Migrated from v1; pending v2 rewrite. */
export default {
  id: 'operations',
  title: 'Observability & Operations',
  summary: 'Measuring, alerting on and safely changing production systems.',
  cards: [
    {
      id: 'observability',
      title: 'Observability',
      difficulty: 'easy',
      meaning: 'Ability to understand system behavior through logs, metrics, and traces.',
      why: 'A design is incomplete if you cannot detect and debug failures.',
      when: 'Every production HLD answer near the end.',
      example: 'Monitor p99 latency, error rate, queue lag, cache hit rate, DB CPU.',
      types: ['Logs', 'Metrics', 'Traces', 'Alerts', 'Dashboards'],
      tradeoffs: 'Too little observability hides failures; too much creates noise and cost.',
      phrase: 'I would add metrics, logs, traces, and alerts for the critical path.',
      hook: 'You cannot fix what you cannot see.',
      tldr: 'Know what is happening when things break.',
      details: [],
      quiz: {
        q: 'Which metric is useful for queue systems?',
        choices: ['Queue lag', 'Font size', 'Number of CSS files', 'Browser zoom'],
        answer: 0,
        why: 'Queue lag shows whether consumers are falling behind.',
      },
      refs: [{ text: 'Acing SDI: Logging, monitoring, alerting' }, { text: 'DDIA Ch.12: Observing derived state' }],
    },
    {
      id: 'logs-metrics-traces',
      title: 'Logs, Metrics, and Traces',
      difficulty: 'medium',
      meaning: 'Logs explain events, metrics show numeric trends, and traces connect work across services for a single request.',
      why: 'In a distributed system, failures rarely stay inside one component. Observability lets you detect symptoms, locate bottlenecks, and debug cross-service behavior.',
      when: 'Use logs for detailed investigation, metrics for dashboards/alerts, and traces for latency paths through services.',
      example:
        'A checkout request is slow. Metrics show p99 latency increased, traces show Payment Service is the slow span, and logs show provider timeout errors.',
      types: ['Structured logs', 'Counters', 'Gauges', 'Histograms', 'Distributed traces', 'Correlation IDs'],
      tradeoffs:
        'More telemetry improves debugging but increases cost and noise. Sample high-volume traces and avoid logging sensitive data.',
      phrase: 'I would add structured logs, RED/USE metrics, distributed tracing with correlation IDs, and alerts on user-facing SLOs.',
      hook: 'Three lenses for production.',
      tldr: 'Logs say what happened, metrics say how often, traces say where time went.',
      details: [],
      quiz: {
        q: 'Which telemetry is best for following one request across many services?',
        choices: ['Distributed tracing', 'A CDN cache header', 'A SQL index', 'A load balancer algorithm'],
        answer: 0,
        why: 'Tracing links spans across services for a single request path.',
      },
      refs: [{ text: 'DDIA Ch.1: Operability' }, { text: 'Acing SDI Ch.2.5: Logging, monitoring, and alerting' }],
    },
    {
      id: 'slo-sla-error-budget',
      title: 'SLO, SLA, and Error Budget',
      difficulty: 'medium',
      meaning:
        'An SLO is an internal reliability target, an SLA is an external promise, and an error budget is the allowed unreliability before reliability work takes priority.',
      why: 'Reliability is not “make everything perfect.” Teams need explicit targets so they can balance feature speed, cost, and operational safety.',
      when: 'Use SLOs for user-facing availability, latency, correctness, freshness, and durability goals.',
      example:
        'A feed service has an SLO that 99.9% of feed reads complete under 300 ms over 30 days. If it burns too much error budget, risky releases pause.',
      types: ['Availability SLO', 'Latency SLO', 'Freshness SLO', 'Durability SLO', 'Correctness SLO'],
      tradeoffs: 'Too strict SLOs are expensive and slow down shipping. Too loose SLOs hurt users. Pick targets based on user impact.',
      phrase:
        'I would define SLOs on user-visible behavior, alert on error-budget burn rate, and use the budget to decide when reliability work overrides feature work.',
      hook: 'Budget your failures.',
      tldr: 'Reliability target plus allowed failure budget.',
      details: [],
      quiz: {
        q: 'What does an error budget represent?',
        choices: ['Allowed unreliability before action is needed', 'Monthly cloud bill', 'Number of database shards', 'Cache memory limit'],
        answer: 0,
        why: 'The error budget is the amount of failure tolerated while still meeting the SLO.',
      },
      refs: [{ text: 'DDIA Ch.1: Reliability and Operability' }, { text: 'Acing SDI Ch.2.5: Monitoring and alerting' }],
    },
    {
      id: 'reconciliation-auditing',
      title: 'Reconciliation and Auditing',
      difficulty: 'medium',
      meaning:
        'Reconciliation compares records across systems to detect and repair mismatches. Auditing records actions and checks invariants over time.',
      why: 'Async systems can silently diverge because of retries, partial failures, dropped events, duplicate messages, or manual corrections. Monitoring alone may not catch data correctness bugs.',
      when: 'Use it for payments, inventory, ledgers, data pipelines, notifications, analytics, and any workflow where correctness matters after async processing.',
      example:
        'A payment system compares internal ledger entries with provider settlement files each night and opens repair jobs for missing or mismatched records.',
      types: ['Batch reconciliation', 'Streaming audit', 'Invariant checks', 'Ledger audit', 'Data quality checks'],
      tradeoffs:
        'Reconciliation is not a substitute for good write-path correctness, but it catches long-tail bugs and external-system mismatches.',
      phrase:
        'For correctness-critical workflows, I would add reconciliation jobs that compare source-of-truth records against downstream state and alert or repair mismatches.',
      hook: 'Nightly truth check.',
      tldr: 'Trust the pipeline, but verify it later.',
      details: [],
      quiz: {
        q: 'Why add reconciliation to an async payment workflow?',
        choices: ['To catch silent mismatches across systems', 'To reduce CSS size', 'To replace authentication', 'To make DNS faster'],
        answer: 0,
        why: 'Async workflows can diverge. Reconciliation detects and helps repair inconsistencies.',
      },
      refs: [{ text: 'Acing SDI Ch.10: Database batch auditing service' }, { text: 'DDIA Ch.12: Timeliness and integrity' }],
    },
  ],
};
