/** Module 14 — Observability & Operations. Logs, metrics and traces, SLOs and error budgets, alerting, safe deployments, and reconciliation of stored data. */
export default {
  id: 'operations',
  title: 'Observability & Operations',
  summary: 'See what production is doing, alert on what users feel, ship changes safely, and verify data stays correct.',
  cards: [
    {
      id: 'observability',
      title: 'Logs, metrics and traces',
      difficulty: 'medium',
      meaning:
        'Observability is a measure of how well a system is instrumented and how easily you can find out what is happening inside it (Acing’s definition). It rests on three signals: logs, timestamped records of individual events; metrics, numbers aggregated over time such as request rate and p99 latency; and traces, the path and timing of one request across every service it touches.',
      why: 'Without logs, metrics and traces a production system is opaque: you cannot tell whether a change meant to cut p99 by 10% did so, why callers of your service see errors, or which of 20 services made a checkout slow. Acing tells candidates never to forget monitoring, because it is how every other claim in a design gets verified in production.',
      when: 'Every design, at least in the wrap-up: name the golden signals for the critical path, what each request logs, and how a slow request is followed across services. Go deeper for systems with many services, asynchronous pipelines or strict latency targets.',
      example:
        'Checkout p99 jumps from 300 ms to 2 s. The latency histogram shows the jump began at 14:05; traces sampled from slow checkouts show 1.6 s spent in the payment service’s call to the PSP; filtering the payment service’s structured logs by those trace IDs shows PSP timeouts and retry counts. Metrics found the symptom, traces located it and logs explained it.',
      types: [
        'Structured logs with a request (correlation) ID',
        'Counters (requests, errors)',
        'Gauges (queue depth, memory in use)',
        'Histograms (latency distributions, percentiles)',
        'Distributed traces: spans with parent IDs',
        'Golden signals: latency, traffic, errors, saturation',
      ],
      tradeoffs:
        'Telemetry costs money and some performance: 100 K requests/s with a 1 KB log line each is about 8.6 TB of logs a day, high-cardinality labels (a series per user ID) explode time-series storage, and tracing every request adds overhead. Sampling, retention limits and downsampling cut the cost but can drop the one rare request you need, and logs leak data when PII or secrets are written to them.',
      phrase:
        'I’d track the four golden signals per endpoint, write structured logs carrying the trace ID, and sample traces while keeping every slow or failed one, so an alert leads to a root cause.',
      hook: 'Metrics detect, traces locate, logs explain.',
      tldr: 'Metrics say something is wrong, traces show where, logs show why; tie them together with one request ID and control the cost with sampling.',
      details: [
        'Golden signals (Acing 2.5, citing Google’s SRE book): latency, alerting when it exceeds the SLA, such as p99 above 1 s over a sliding window; traffic in requests per second, alerting above the load limit found by load testing; errors, with high-urgency alerts on 4xx and 5xx responses and lower urgency for failed audits; and saturation of the constrained resource (CPU, memory, I/O), including storage forecast to run out within hours or days. Acing’s three instruments of monitoring are metrics, dashboards and alerts, all populated by processing log data.',
        'Logging practices (Acing, after Scholl et al.): structured entries that tools can parse; a unique ID in each entry to trace a request across services; small, readable, useful entries; one time zone and timestamp format everywhere; a level on each entry (debug, info, error); and no passwords, connection strings or other PII. Request-level logs record latency, caller, path, parameters and status code; host logs record CPU, memory and network I/O. Ship them to a central store such as the ELK stack (Elasticsearch, Logstash, Beats, Kibana) or Splunk.',
        'Metric types (Prometheus and OpenTelemetry conventions, not from the books): a counter only increases (requests, errors), so dashboards plot its rate; a gauge goes up and down (queue depth, open connections); a histogram counts observations in buckets. DDIA warns that averaging percentiles across machines or time is meaningless, while histograms can be added and then queried for p99. Keep label cardinality bounded (endpoint and status code, never user ID), and downsample old data into coarser averages, as Acing describes for time-series databases.',
        'Distributed tracing: the edge assigns each request a trace ID, every service records spans (operation, start, duration, parent span) and passes the IDs on in request headers, so one trace shows the whole call tree. Xu defines tracing as following a request as it flows from service to service, and Acing’s service-mesh observability plane uses Zipkin or Jaeger. Tracing every request is costly, so systems sample a small share and keep all errors and slow requests (tail-based sampling, industry practice); writing the trace ID into every log line links each trace to its logs.',
        'Beyond request metrics: Xu adds aggregated tier metrics (the whole database or cache tier) and key business metrics such as daily active users, retention and revenue, which reveal failures no error rate shows. Acing adds metrics for the design’s own requirements, such as cache hits, misses and faults, and warns about silent failures, such as an endpoint returning 200 when it should fail, which only audits of the stored data catch (see the reconciliation card).',
      ],
      quiz: {
        q: 'Checkout’s p99 latency doubled after a release, yet each of its 12 downstream services shows a normal average latency on its dashboard. What is the fastest way to find the slow hop?',
        choices: [
          'Compare each downstream service’s average latency before and after the release',
          'Search every service’s logs for timeout errors during the slow period',
          'Inspect traces of slow checkout requests and compare their span durations',
          'Check each host’s CPU dashboard to find the service that is saturated',
        ],
        answer: 2,
        why: 'Averages hide the tail: a dependency can keep its mean flat while its slowest calls, the ones on slow checkouts, get much slower, and a new call or extra retries can add hops no single dashboard shows. Traces of the slow requests show where their time went, hop by hop. A log search finds errors but not slowness without errors, and a CPU dashboard helps only when the cause is saturation, while a lock, a slow query or a retry loop leaves CPU flat.',
      },
      refs: [
        { src: 'acing', ch: 2, sec: '2.5' },
        { src: 'xu1', ch: 1, sec: 'Logging, metrics, automation' },
        { src: 'ddia', ch: 1, sec: 'Describing Performance' },
        { src: 'acing', ch: 6, sec: '6.2' },
      ],
    },
    {
      id: 'slo-sla-error-budget',
      title: 'SLIs, SLOs, SLAs and error budgets',
      difficulty: 'medium',
      meaning:
        'An SLI (service level indicator) is a measured ratio of good events to valid events, such as the share of requests answered successfully within 300 ms. An SLO (objective) is the target for an SLI over a window, such as 99.9% over 30 days. An SLA (agreement) is a contract with customers that attaches consequences, usually refunds, to a looser target. The error budget is what the SLO allows to fail: 100% minus the target.',
      why: '“As reliable as possible” has no stopping point and freezes feature work, while having no target lets reliability erode unnoticed. An SLO states how much unreliability users tolerate, and the error budget turns it into a shared rule: while budget remains, ship; once it is spent, slow releases and fix reliability. DDIA’s example SLA counts a service as up only if its median is under 200 ms and its p99 under 1 s, and requires it to be up 99.9% of the time.',
      when: 'Stating non-functional requirements with numbers, choosing what pages someone, setting release pace, negotiating with dependency owners, and whenever an interviewer asks “how available?” or “how fast?”. Start from user journeys (load the feed, place an order), not from host metrics.',
      example:
        'A feed API serves 1 B requests every 30 days with an SLO of 99.9% of requests succeeding within 300 ms. The budget is 0.1%: 1 M bad requests, or 43.2 minutes of full outage (0.001 × 30 × 24 × 60). A bad deploy that fails 20% of requests for 30 minutes spends 0.2 × 30 = 6 outage-minutes, 14% of the budget, so risky launches wait until the budget recovers. The customer SLA promises 99.5%, leaving a margin before refunds are owed.',
      types: [
        'Availability SLI: good requests ÷ valid requests',
        'Latency SLI: share of requests under a threshold',
        'Freshness SLI: share of data updated within N minutes',
        'Correctness and durability SLIs',
        'Error budget = 1 − SLO',
        'Burn-rate alerts with fast and slow windows',
      ],
      tradeoffs:
        'Each extra nine shrinks the budget tenfold and costs more redundancy, slower rollouts and on-call load: a 99.99% SLO allows 4.3 minutes per 30 days, less than one manual rollback. Too loose an SLO lets users suffer while dashboards stay green, too many SLOs dilute attention, and an SLO tighter than your dependencies can deliver is unachievable. Enforcing the budget means saying no to launches, which needs product owners to agree in advance.',
      phrase:
        'I’d define SLIs from user journeys, set a 99.9% SLO over 30 days, about 43 minutes of budget, alert on burn rate, and slow releases when the budget runs out.',
      hook: 'Reliability is a budget to spend.',
      tldr: 'Measure what users feel (SLIs), set a target below 100% (SLO), promise customers less (SLA), and spend the gap as an error budget.',
      details: [
        'What the books say: DDIA notes that SLOs and SLAs are usually stated as percentiles and that an SLA is a contract whose breach can entitle customers to refunds; Xu notes that Amazon, Google and Microsoft set their cloud SLAs at 99.9% or above. SLI, SLO and error budget as precise terms come from Google’s SRE practice, not the books. Keep the internal SLO stricter than the SLA so you are warned before you owe money.',
        'Budget arithmetic: 30 days are 43,200 minutes, so 99.9% allows 43.2 minutes and 99.99% allows 4.3; counted in requests, 99.9% of 1 B requests allows 1 M failures. A full outage spends budget at one minute per minute, while failing 10% of requests spends it at 0.1 minute per minute, so partial degradation counts in proportion. Use a rolling 30-day window rather than calendar months, so the budget does not reset right after a bad week.',
        'Burn-rate alerting (Google’s SRE workbook, not the books): the burn rate is how fast the budget is being spent relative to the pace that would use exactly all of it in the window; at 1×, a 30-day budget lasts 30 days. A common setup pages at 14.4× sustained over 1 hour (2% of the budget gone) or 6× over 6 hours (5%), and opens a ticket at 1× over 3 days (10%), each confirmed by a short window so the alert clears soon after recovery. It catches sudden outages and slow leaks without paging on every blip.',
        'Choosing SLIs: start from what users do (open the feed, send a message, check out) and measure as close to them as possible, at the load balancer or in the client, since server logs miss requests that never arrived. Count only valid requests (exclude 4xx caused by bad input), pick a latency threshold per journey, and add freshness for pipelines (95% of events visible within 5 minutes) and correctness where money is involved. A handful of SLOs per service keeps attention on what matters.',
        'Composing targets: hard dependencies multiply (two 99.9% services in series give about 99.8%), so a service cannot promise more than its critical path allows without redundancy, caching or graceful degradation (see the availability-nines card). Acing ties latency alerts to the SLA, such as p99 above 1 s over a sliding window, and its batch-auditing design gives tables a freshness SLA on how often new rows arrive.',
      ],
      quiz: {
        q: 'A service has a 99.9% request-success SLO over 30 days. A deploy makes 25% of requests fail for 40 minutes before it is rolled back. How much of the error budget did the incident use?',
        choices: [
          'About 23%: a quarter of requests failing for 40 minutes equals 10 minutes',
          'About 93%: the incident lasted 40 of the 43 minutes in the budget',
          'None: the service stayed up and three quarters of requests succeeded',
          'All of it: any incident longer than 30 minutes breaches a 99.9% SLO',
        ],
        answer: 0,
        why: 'A request-based SLO counts failed requests: 25% failing for 40 minutes equals 0.25 × 40 = 10 minutes of full outage, about 23% of the 43.2-minute budget (0.1% of 30 days). Counting all 40 minutes as downtime overstates the cost fourfold, uptime-based thinking ignores the failed requests users saw, and no fixed incident length breaches an SLO; only the share of bad requests in the window does.',
      },
      refs: [
        { src: 'ddia', ch: 1, sec: 'Describing Performance' },
        { src: 'xu1', ch: 2, sec: 'Availability numbers' },
        { src: 'acing', ch: 2, sec: '2.5' },
        { src: 'acing', ch: 3, sec: '3.2' },
      ],
    },
    {
      id: 'monitoring-alerting',
      title: 'Monitoring and alerting',
      difficulty: 'medium',
      meaning:
        'Monitoring continuously evaluates metrics and logs against expectations; alerting notifies a person or an automated responder when a condition needs action. A good alert fires on a symptom users feel, carries a severity that decides whether it pages someone now or files a ticket, and links to a runbook that says what to check and do.',
      why: 'Alerts on causes, such as one host at 90% CPU, page people for problems users never notice and miss failures nobody predicted. Noisy alerts teach on-call engineers to ignore pages (alert fatigue), so real incidents wait. And an on-call engineer may not know the failing component, so an alert without a runbook turns minutes of mitigation into an hour of investigation (Acing).',
      when: 'Every production design: say which few conditions page someone (error rate, latency SLO burn, queue lag, capacity forecasts), which only create tickets, and who is on call. Go deeper when asked to design the monitoring system itself (Xu Vol. 2 ch. 5) or when the system can fail silently, as a stalled pipeline does.',
      example:
        'An order service pages when 5xx responses exceed 2% for 5 minutes or checkout p99 exceeds 1 s, and files a ticket when its database disk is forecast to fill within 3 days. Each alert links to a runbook: check the payment provider’s error rate, and if it is up, enable the fallback flag. Postmortems showed the fallback was always the first step, so the team automated it and turned that page into a notification.',
      types: [
        'Symptom alerts (errors, latency, SLO burn)',
        'Cause and capacity alerts (saturation, disk forecasts)',
        'Severity: page now, ticket, or dashboard only',
        'Static thresholds vs anomaly detection',
        'Pull vs push metric collection',
        'Runbooks, on-call rotation, postmortems',
      ],
      tradeoffs:
        'Sensitive thresholds catch problems early but page on noise; lenient thresholds and long evaluation windows miss short outages or catch them late. Anomaly detection finds unexpected patterns but needs training data, tuning of precision against recall, and is costly enough that Acing reserves it for critical datasets. Building your own alerting pipeline gives control but creates a system that must be more reliable than everything it watches, and every alert adds on-call load.',
      phrase:
        'I’d page only on user-facing symptoms such as error rate, p99 latency and SLO burn, send cause alerts like disk forecasts to tickets, deduplicate alerts, and give each one a runbook.',
      hook: 'Page on pain, not on noise.',
      tldr: 'Alert on symptoms users feel, route by severity, deduplicate, attach a runbook, and automate any fix the runbook keeps repeating.',
      details: [
        'Responding to alerts (Acing 2.5): sort failures by urgency (high-urgency needs attention now, low-urgency can wait), put high-urgency alerts on an on-call rotation, and write a runbook listing each alert, its possible causes and the steps to find and fix them. Runbook steps that are just commands to paste should be automated, with logging that they ran; Acing calls skipping this “runbook abuse”. After an outage, write a blameless postmortem, because blame teaches people to hide problems.',
        'Xu’s alerting pipeline (Vol. 2 ch. 5): rules live in YAML config files, for example instance_down: up == 0 for 5 minutes with severity page, cached for the alert manager, which evaluates them against the query service at fixed intervals. The alert manager filters, merges and deduplicates (three disk_usage > 90% events on one instance become one alert), restricts who may change alerts, and retries so each notification goes out at least once. Alert states (inactive, pending, firing, resolved) live in a key-value store such as Cassandra; firing alerts flow through Kafka to consumers that send email, SMS, PagerDuty or HTTP notifications.',
        'Pull vs push collection (Xu): in pull, collectors scrape a /metrics endpoint on each target found through service discovery (Prometheus), which makes debugging easy and shows a dead target at once, but needs network reach to every target; a pool of collectors splits targets with consistent hashing so none is scraped twice. In push, an agent on each host sends metrics (CloudWatch, Graphite), which suits short-lived jobs and firewalled networks, but a silent host may be down or merely unreachable, and pushed data must be authenticated. Large organizations often run both.',
        'Against alert fatigue (SRE practice beyond the books, consistent with Acing’s urgency levels and Xu’s merge step): every page should be urgent, actionable and user-affecting, or it becomes a ticket or a dashboard. Fire on sustained conditions (for: 5m) rather than single samples, group related alerts into one per incident instead of one per host, and review pages afterward: if nobody needed to act, delete or retune the alert.',
        'Anomaly detection (Acing 2.5): instead of a fixed threshold, a model trained on past data scores how likely each new point is to be anomalous, validated and tested on labeled sets and tuned for precision against recall; an unusual rise or fall can reveal a broken pipeline or a market change. A cheaper middle ground compares with the same period last week, as Acing’s audit that alerts when daily sales move more than 10% from the same day a week earlier. Xu keeps raw metrics 7 days, 1-minute rollups 30 days and 1-hour rollups a year.',
      ],
      quiz: {
        q: 'A team gets about 40 pages a week: single hosts at 85% CPU, spikes that clear within a minute, and duplicate pages for one database problem. Real outages are now acknowledged slowly. Which change helps most?',
        choices: [
          'Add alerts on more intermediate causes so problems are caught earlier',
          'Lower every CPU threshold so busy hosts are replaced before they fail',
          'Send all alerts to a shared team channel instead of paging one person',
          'Page only on sustained user-facing symptoms; dedupe and ticket the rest',
        ],
        answer: 3,
        why: 'These pages are noise: high CPU on one host and one-minute spikes rarely hurt users, and duplicates multiply one problem. Paging only on sustained symptoms such as error rate, latency or SLO burn, grouping related alerts and sending cause signals to tickets restores trust in each page. More cause alerts and lower thresholds add noise, and a shared channel spreads the fatigue across the team while leaving real incidents without an owner.',
      },
      refs: [
        { src: 'xu2', ch: 5, sec: 'Alerting system' },
        { src: 'acing', ch: 2, sec: '2.5' },
        { src: 'xu2', ch: 5, sec: 'Pull vs push models' },
      ],
    },
    {
      id: 'deployment-strategies',
      title: 'Deployment strategies',
      difficulty: 'medium',
      meaning:
        'Ways to move a new version into production while limiting the damage a bad one can do. A rolling deploy replaces instances a few at a time; blue-green deploys to a separate full environment and switches all traffic at once; a canary sends a small share of traffic to the new version and widens it only while its metrics stay healthy; feature flags separate deploying code from releasing a feature.',
      why: 'Changes cause a large share of outages: DDIA cites a study of large internet services in which operator configuration errors were the leading cause. DDIA’s defenses include rolling out new code gradually, so a bug reaches only a few users, and making rollback fast. Gradual, metric-gated releases turn a bad build into a small, short incident instead of a full outage.',
      when: 'Every service whose users notice downtime, especially with frequent releases, many instances, several data centers or regions, and schema or protocol changes. The choice depends on how fast you must roll back, whether you can pay for double capacity, and whether old and new versions can run side by side.',
      example:
        'A payments API on 200 instances deploys v42 as a canary: 1% of traffic for 15 minutes, then 5%, 25%, 50% and 100%. At each step the pipeline compares the canary’s error rate and p99 with the rest of the fleet; at 5% the canary’s 5xx rate is 0.8% against a baseline of 0.1%, so the pipeline shifts traffic back to v41 and pages the owner. Only 5% of requests were exposed, for about 10 minutes.',
      types: [
        'Rolling (staged) deployment',
        'Blue-green (zero-downtime switch)',
        'Canary with automated rollback',
        'Feature flags and dark launches',
        'A/B experiments (behavior, not build health)',
        'Expand–contract changes for schemas and APIs',
      ],
      tradeoffs:
        'Rolling deploys need no spare capacity but run two versions at once and roll back slowly, batch by batch. Blue-green rolls back instantly by switching back, at the cost of double capacity and a shared database both versions must handle. Canaries limit the blast radius but need enough traffic and good metrics to judge, and they slow releases. Flags add code paths and stale-flag debt, and every strategy requires data that old and new versions can both read.',
      phrase:
        'I’d ship through CI/CD as a canary, 1% then 5% then wider, with automated rollback on error rate or p99 regressions, flags for risky features, and expand–contract schema changes so versions can coexist.',
      hook: 'Small blast radius, fast rollback.',
      tldr: 'Release gradually, judge each step by its metrics, roll back automatically, and keep old and new versions compatible while both run.',
      details: [
        'Gradual rollout (Acing 1.4): deploy to a growing share of hosts, such as 1%, 5%, 10%, 25%, 50%, 75% and then 100%, monitoring each step, and roll back manually or automatically on bugs that slipped through testing, crashes, rising latency or timeouts, memory leaks, higher CPU, memory or storage use, or increased user churn. The CD tool divides the cluster into groups and assigns hosts to them. Experimentation is different: A/B tests use a feature-toggle tool to measure how a UX change affects behavior, not whether a build is healthy.',
        'Blue-green, which Acing 3.7 calls zero-downtime deployment: the new version runs on an idle copy of the environment, is tested there, and the load balancer or DNS then moves all traffic; rollback is moving it back. Acing’s appendix A names canary among the patterns CD tools support; in practice the canary is compared with the baseline on errors, latency and saturation and promoted or aborted automatically. Mobile apps cannot be rolled back quickly because releases go through app stores (Acing), so mobile features ship dark behind server-side flags.',
        'Feature flags and dark launches (industry terms): code ships disabled and is switched on per user, cohort or percentage, so deploying and releasing become separate decisions and a kill switch turns a feature off without a deploy; Acing uses flags to show unfinished features in development and staging only. A dark launch runs new code on real traffic without showing its results, for example shadow reads compared with the old path. Remove flags after launch, or untested combinations pile up.',
        'Compatibility during rolling upgrades (DDIA ch. 4): mid-deploy, old and new code run at once and read each other’s data, so new code must read old data (backward compatibility) and old code must tolerate new data (forward compatibility), including keeping fields it does not understand when it rewrites a record. Schema changes therefore go expand, migrate, contract across several deploys (see the online schema migrations card), and a rollback must not strand data the old version cannot read.',
        'Pipeline and data centers: continuous integration verifies every check-in automatically (Xu), and continuous deployment makes deploys and rollbacks routine, the fast feedback cycle Acing credits for maintainability, with static analysis such as SonarQube as another gate. With several data centers, Xu stresses testing in each location and automated deployment tools that keep every site consistent; release one region at a time so a bad build never reaches all of them at once.',
      ],
      quiz: {
        q: 'A new version writes orders with a new required field. Midway through a rolling deploy, old instances start failing when they read orders written by new instances. What should the team have done?',
        choices: [
          'Used a blue-green deploy so that the two versions never run together',
          'Made the field optional and readable by old code before requiring it',
          'Rolled the deploy out faster so the two versions overlap for less time',
          'Pinned each user to one version with sticky sessions during the deploy',
        ],
        answer: 1,
        why: 'Rolling and canary deploys run old and new code against the same data, so new writes must stay readable by old code: add the field as optional, deploy readers that tolerate it, and only later require it (expand, then contract). Blue-green still shares the database, and a rollback would hit the same records; a faster rollout shortens the failure window without closing it; and sticky sessions keep a user on one version, not the data both versions read.',
      },
      refs: [
        { src: 'acing', ch: 1, sec: '1.4' },
        { src: 'acing', ch: 3, sec: '3.7' },
        { src: 'ddia', ch: 4, sec: 'Dataflow Through Databases' },
        { src: 'xu1', ch: 1, sec: 'Data centers' },
      ],
    },
    {
      id: 'reconciliation-auditing',
      title: 'Reconciliation and data auditing',
      difficulty: 'medium',
      meaning:
        'Reconciliation periodically compares records of the same facts held in different systems (your ledger and a payment provider’s settlement file, a source table and its downstream copy, two data centers) and flags or repairs the differences. Data auditing runs validation queries against stored data and alerts when a condition fails, catching errors that got past request-time validation.',
      why: 'Asynchronous systems drift silently: a message is lost, a retry applies twice, a provider records a different amount, a bug writes an invalid row and still returns 200. Request rates and error metrics cannot see any of this. Xu calls reconciliation the last line of defense in a payment system, and DDIA argues that since hardware and software never fully live up to their promises, data must be checked rather than trusted.',
      when: 'Payments, ledgers, wallets and billing; inventory and bookings; data pipelines and ETL; aggregates also computed in real time; data replicated across data centers; migrations and copies between tables; and any integration with an external system whose records you do not control.',
      example:
        'Every night the PSP sends a settlement file with the day’s transactions and the account balance. The reconciliation job joins it with the ledger on the PSP reference: 2,000,000 rows match; 37 are in the ledger but not in the file (captures still pending, resolved the next night); 4 differ in amount, a known rounding bug fixed by an automated adjustment; and 1 cannot be explained, so it goes to a queue the finance team investigates by hand.',
      types: [
        'External reconciliation (settlement files, bank statements)',
        'Internal reconciliation (ledger vs wallet, source vs copy)',
        'Validation queries with conditions (batch audits)',
        'Upstream vs downstream comparison in pipelines',
        'Cross-data-center sampling audits',
        'Batch vs real-time result comparison',
      ],
      tradeoffs:
        'Audits and reconciliations cost compute and database load, so they run off-peak, on replicas or on recent partitions only, and they find problems hours after they happen. Reconciliation shows that records differ, not why (Xu); repairs often need people, and each automated fix is code that can itself be wrong. Strict thresholds flood owners with false alarms and loose ones let real drift through. It complements write-path correctness and never replaces it.',
      phrase:
        'Because the PSP and our ledger can drift, I’d reconcile nightly against the settlement file, auto-fix known mismatch classes, queue the rest for finance, and alert when the unmatched count jumps.',
      hook: 'Trust the pipeline, verify the data.',
      tldr: 'Periodically compare records across systems and run validation queries on stored data, because silent errors slip past every request-time check.',
      details: [
        'Payment reconciliation (Xu Vol. 2 ch. 11): every night the PSP or bank sends a settlement file with the account balance and every transaction of the day; the reconciliation system parses it and compares it with the ledger, and also checks internal consistency, such as ledger against wallet. Mismatches fall into three classes: classifiable with an automated adjustment; classifiable but too costly to automate, so they go to a job queue for the finance team; and unclassifiable, which go to a separate queue for manual investigation. Even with idempotent PSP APIs, reconciliation stays, because the external system is not always right.',
        'Validation queries (Acing ch. 10): an audit is a query plus a condition on its result, run on a schedule (Airflow or cron) with an alert when the condition fails. Examples: the newest transaction is under 24 hours old; no user made more than 5 purchases yesterday; a coupon is used at most 100 times a day; every sales_na row joins to a North American country code; daily sales differ from the same day last week by under 10%. Acing’s case for audits: a row dated five years in the future passed validation, went unnoticed for five years, and could not be traced because logs were kept for two weeks.',
        'What only audits catch (Acing): duplicate and missing rows, which per-request validation never sees; silent errors where an endpoint returned 200 with bad data; and files from outside the organization, such as multi-GB partner files loaded with LOAD DATA and checked with SELECT. In a pipeline, a failed audit should disable the downstream jobs and alert their owners so bad data does not spread. Acing’s other audits compare the latest partitions of upstream and downstream tables and sample data across data centers; the design draws on Uber’s Trust data-quality platform.',
        'Trust, but verify (DDIA ch. 12): even mature databases have had integrity bugs (DDIA cites MySQL failing to maintain a uniqueness constraint), and disks corrupt data silently, so HDFS and S3 continually read files back and compare replicas, and restores from backup must be tested. Check end to end: the more of a pipeline one check covers, the fewer places corruption can hide. Event sourcing helps, because rerunning the derivation from the immutable log must reproduce the same state, and hashes reveal a corrupted log.',
        'Aggregates and limits: Xu’s ad-click design reconciles the real-time per-minute counts with an end-of-day batch job over the raw events sorted by event time; the totals can still differ slightly because of late events, so reconciliation needs a tolerance. Xu’s digital-wallet chapter names the limitation: reconciliation shows that a difference exists but not how it arose, which is why that design adds event sourcing so balances can be reproduced by replay.',
      ],
      quiz: {
        q: 'A payment service sends an idempotency key on every PSP call and has no known bugs. A teammate proposes dropping the nightly reconciliation against the PSP’s settlement file. What is the strongest argument for keeping it?',
        choices: [
          'Idempotency stops duplicate charges, but the PSP’s records can still disagree',
          'It lets the service skip request-time validation of payment amounts',
          'It replaces payment monitoring, so the error alerts can be removed',
          'It retries failed payments on its own, which idempotency cannot do',
        ],
        answer: 0,
        why: 'Idempotency stops your own retries from duplicating a charge, but it cannot reveal a payment the PSP captured that you recorded as failed, a lost webhook, an amount changed by fees or currency conversion, or a bug on either side; Xu keeps reconciliation even with idempotent PSP APIs because the external system is not always right. Reconciliation detects differences after the fact: it neither replaces request-time validation or monitoring nor retries payments itself.',
      },
      refs: [
        { src: 'xu2', ch: 11, sec: 'Reconciliation' },
        { src: 'acing', ch: 10, sec: '10.1' },
        { src: 'ddia', ch: 12, sec: 'Trust, but Verify' },
        { src: 'acing', ch: 10, sec: '10.11' },
      ],
    },
  ],
};
