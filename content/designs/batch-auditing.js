/** Design a database batch auditing service: scheduled validation queries with alerts (Acing ch. 10, with Acing 2.5 and DDIA ch. 12). */
export const guided = {
  id: 'batch-auditing',
  title: 'Design a Database Batch Auditing Service',
  category: 'data-analytics',
  difficulty: 'medium',
  tags: ['data quality', 'silent errors', 'Airflow', 'query limits', 'alert deduplication'],
  concepts: [
    'reconciliation-auditing',
    'back-of-envelope',
    'monitoring-alerting',
    'batch-vs-stream',
    'bulkheads-load-shedding',
    'partitioned-log',
    'idempotent-consumers',
    'failover-split-brain',
    'authn-authz',
    'slo-sla-error-budget',
  ],
  refs: [
    { src: 'acing', ch: 10 },
    { src: 'acing', ch: 10, sec: '10.6' },
    { src: 'acing', ch: 2, sec: '2.5' },
    { src: 'ddia', ch: 12, sec: 'Trust, but Verify' },
  ],
  steps: [
    {
      name: 'Clarify scope',
      points: [
        'A shared service for manually defined validations (Acing’s scope): table owners define periodic batch audits of their tables, and a failed audit alerts them. Acing calls the question unusually open-ended and its design one of many; Uber’s Trust data quality platform inspired it.',
        'An audit job (10.4): an interval (minute, hour, day or custom), owners, a validation query in SQL or a related dialect (HiveQL, Trino, Cassandra) and a conditional statement on the query’s result, such as “the latest timestamp is less than 24 hours ago”.',
        'Users create, read, update and delete jobs; view logs of past and running jobs with their errors and condition results; and view each alert’s status and history: when it fired, and whether and when it was resolved.',
        'Limits (10.4): a job must complete within 6 hours and each database query within 15 minutes, so the service disallows jobs with long-running queries.',
        'Data quality has six dimensions (Acing, after heavy.ai): accuracy, completeness, consistency across locations, validity of format and range, uniqueness and timeliness. Rules people write cover them here; anomaly detection, the statistical alternative (Acing 2.5), is out of scope.',
        'Out of scope: repairing data. A transaction supervisor (Acing 5.5) also returns the differences between stores and the operations that restore consistency; an audit only says pass or fail, and alerts.',
      ],
    },
    {
      name: 'Why audit at all',
      points: [
        'The objection (10.1): audits reward sloppiness. Replicate and back up instead of losing data; reject invalid requests with 400, 409 or 422; enforce rules with database constraints and unit-tested application validation, since databases change more slowly than applications.',
        'Replication leaves a gap: a leader can fail before it replicates. Quorum writes narrow it; MongoDB with write concern 1 acknowledges on the leader alone and rolls those writes back when the old leader rejoins. (Acing’s wording implies w = 1 keeps every node consistent; it means only the leader acknowledged.)',
        'Constraints fall short too: critics call them premature and incomplete, GitHub and Alibaba forbid foreign keys, and DDIA saw MySQL fail to enforce a uniqueness constraint. Application code, far less tested than databases, has more bugs still.',
        'Acing’s war story: an endpoint accepted dates up to a week ahead, but that check shipped months after launch, so a row dated five years out sat unnoticed until a daily ETL job reached it five years later. Two-week log retention left the cause unprovable; a periodic audit would have caught it any time.',
        'Some problems only batch audits catch: duplicate or missing rows, and checks that need earlier data. A common use is validating large (>1 GB) external files: load them with MySQL’s LOAD DATA, much faster than INSERT, and audit with SELECTs, or use Hive or Spark on HDFS. Dirty data may still beat no data.',
        'DDIA’s “trust, but verify”: failures are silent, as when a GitHub failover reused primary keys already stored in Redis and showed private data to the wrong users. Read data back and check it, as HDFS and S3 do against replicas; end-to-end checks cover every component on the path and, like tests, let teams change faster.',
      ],
    },
    {
      name: 'Non-functional requirements',
      points: [
        'Scale (10.4): fewer than 10,000 jobs, so fewer than 10,000 database statements to schedule. Jobs and logs are read only through our UI, so request traffic is low.',
        'Availability: an internal system that no other system depends on directly, so high availability is not required. Alerts are the exception (our emphasis): a lost alert hides bad data, so delivery must survive crashes, even if late.',
        'Security: access control on every job, which only its owners may create, read, update or delete; authentication through a shared OpenID Connect service (Acing appendix B).',
        'Accuracy: an audit’s result must be exactly what its configuration defines. A wrong pass hides bad data, and a wrong fail teaches owners to ignore alerts (our gloss).',
        'Fair use of shared databases (10.6): audit queries must not starve other users or run up usage-billed cloud costs, and each must finish within its period, so an hourly query finishes within the hour.',
        'Latency: 1-second P99 for the backend’s endpoints (10.10); audit results are batch output and only need to land within their job’s period.',
      ],
    },
    {
      name: 'Back-of-the-envelope estimates',
      points: [
        'Runs (assumption: 10% of 10,000 jobs hourly, the rest daily): 1,000 × 24 + 9,000 = 33,000 runs a day ≈ 0.4 runs/s. Request throughput is trivial; query duration and concurrency are the real load.',
        'In flight (Little’s law): at an assumed 1-minute average query, 33,000 × 60 s ÷ 86,400 s ≈ 23 queries at once. If every query used its 15-minute cap, ≈ 340, which is why the caps and concurrency limits exist.',
        'Midnight burst (assumption): if the 9,000 daily jobs all fire at 00:00 against a database allowing 100 concurrent audit queries, draining them takes 9,000 × 1 min ÷ 100 = 90 minutes, three times Acing’s 30-minute wait alert. Spread the start times.',
        'Time budget: a 6-hour job fits at most 6 h ÷ 15 min = 24 back-to-back queries at the cap, and an hourly job at most 4.',
        'Storage (assumption: ~1 KB per run record): 33,000 × 1 KB ≈ 33 MB a day, ~12 GB a year; 10,000 job configurations at a few KB each are tens of MB. One SQL host holds it all.',
        'Alerts (assumption): if 1% of runs fail, that is ~330 alerts a day, but one broken table can fail dozens of jobs at once, so deduplication matters more than volume.',
      ],
    },
    {
      name: 'API',
      points: [
        'Jobs (our naming; Acing gives user stories, not endpoints): POST /jobs { name, cron, owners[], database_type, database, queries[], condition } → 201 { job_id }; GET, PUT and DELETE /jobs/{id}, each allowed only to the job’s owners.',
        'Authoring (10.6): POST /queries/check { database, query } returns rule violations, such as a missing partition-key filter or a JOIN, plus the execution plan. On save, the backend runs the query and accepts it only if it finishes within 10 minutes.',
        'Edit lock (Acing 2.4.2): PUT /jobs/{id}/lock stores unix_locked, edit_username and edit_email for about 10 minutes, so two owners cannot overwrite each other’s query edits.',
        'History: GET /jobs/{id}/runs?from=&to= → [{ run_id, partition, status, started_at, finished_at, query_seconds, condition_result, error }]; GET /alerts?job_id= relays the alerting service’s record of when each alert fired and was resolved; POST /jobs/{id}/runs reruns an audit (10.8).',
        'Internal: the backend registers each generated validation.py with the batch ETL service, which stores it and returns 200 (10.5); each run reports { job_id, run_id, passed, error, duration } on a Kafka results topic that backend hosts consume (10.5.2).',
      ],
    },
    {
      name: 'Data model',
      points: [
        'job_config (Acing 10.5): job_id primary key, name, cron expression, database type (SQL, Hive, Trino, Spark, Cassandra), query and condition. owner (job_id, owner_id) maps jobs to their several owners.',
        'Our extra job_config columns: status (enabled, or disabled with a reason), pipeline_name and level for pipeline audits (10.9), and unix_locked, edit_username and edit_email for the edit lock (2.4.2).',
        'run, one row per audit (Acing stores results in SQL for the UI): run_id, job_id, partition audited, scheduled_at, started_at, finished_at, status (started, in progress, succeeded, failed), condition result, error and query duration. Index (job_id, started_at) for history and (job_id, partition) to skip partitions that passed.',
        'checkpoint (10.5.2): the last consumed offset per Kafka partition. Result rows are keyed by run_id with an insert that ignores duplicates, so replays are harmless; Acing writes INSERT … IF NOT EXISTS, which is Cassandra syntax, so use INSERT IGNORE in MySQL or ON CONFLICT DO NOTHING in PostgreSQL (our correction).',
        'Kept elsewhere: validation.py files in the batch ETL service, which stores functions rather than objects; alerts and their resolution in the shared alerting service; partition keys, freshness SLAs and table incidents in the metadata platform.',
        'Store choice (our sizing): SQL, because the data is small (tens of GB), relational (jobs, owners, runs) and lightly read; a leader with one replica suffices without a high-availability requirement.',
      ],
    },
    {
      name: 'High-level design',
      points: [
        'Start from a script (10.3): run a query, read the result into a variable, check it against a condition, as in Acing’s Python and MySQL listing; comparing several queries is the same loop over a list. Credentials come from a secrets manager and hosts from configuration.',
        'Make it a service: a user logs in, creates a job and enters the database, queries and condition; the backend fills a validation.py template (a short string held in memory on every backend host) and registers it as an Airflow or cron job.',
        'Acing’s template DAG has two tasks, validate then alert, so a failed alert retries without rerunning the expensive queries; its comments suggest one task per query, because otherwise one failed query reruns them all.',
        'Architecture (10.5): UI → backend → a shared, Airflow-like batch ETL service that stores the job files, runs them on schedule, keeps their status and history and returns a Boolean per audit. The auditing service is essentially a wrapper over it.',
        'Around it: shared databases (SQL, Hive, Trino, Spark, Cassandra) reached through a shared database query service (10.7); shared logging, monitoring and alerting services (Acing ch. 9 designs the alerting service); OpenID Connect; and SQL for configurations and results.',
        'Flow: create (generate and register the file) → run (query, then condition, at each interval) → report (result to Kafka) → record (SQL and logging service) → alert (the monitoring service fires on a recorded failure; owners see history through the backend).',
      ],
      diagram: `User ─► UI ─► Backend ─register job (validation.py)─► Batch ETL service
                │  ▲                                   (Airflow-like)
                │  │                                     │      │
                │  └─consume, checkpoint── Kafka ◄─result┘      │ query
                │                          results topic        ▼
                ├─► SQL: job_config, owner, runs      Database query service
                ├─► Logging service                    (concurrency caps)
                ├─► Alerting service: alert history             │
                └─► OpenID Connect: authentication              ▼
                                      SQL · Hive · Trino · Spark · Cassandra
Monitoring service ─watches─► runs in SQL ─failure─► Alerting service`,
    },
    {
      name: 'Deep dive: a validation is a condition on a query result',
      points: [
        'Acing’s model (10.2): run a query, treat its result as a 2D array named result, and evaluate a condition on it; daily audits read only yesterday’s rows. One column: “latest row under 24 hours old” is COUNT(*) over the last day with result[0][0] > 0; an expired coupon code must count 0 after expiry.',
        'Many rows: “at most 5 purchases per user per day” groups yesterday’s rows by user_id. Acing’s condition result.length <= 5 counts users, not purchases; require every cnt ≤ 5, or keep only rows with cnt > 5 (HAVING, or Acing’s subquery) and require an empty result (our correction).',
        'One count: “a coupon code is used at most 100 times a day” returns a single COUNT(*) row, so the condition is result[0][0] <= 100; Acing’s result.length <= 100 is always true (our correction). Across tables: join sales_na to a country_codes dimension table and require no rows outside region NA.',
        'Across queries: alert when a day’s sales move more than 10% from the same weekday a week earlier. Compare complete days (yesterday against 8 days ago) and divide by the older count; Acing’s version uses today’s partial count as both operand and divisor (our correction).',
        'More rules: a minimum number of new rows per hour, non-null strings of 1–255 characters, regex matches, non-negative integers. ORM annotations such as Hibernate’s @NotNull and @Length enforce some at write time; the audit is an extra layer, and a failure means a silent error. HiveQL, Trino, Spark or plain code work the same way.',
        'Decision (our recommendation): write each rule as a query for violations and pass only on an empty result, as Acing’s alternative queries do; this avoids the result.length slips and names the bad rows in the alert. Cost: authors must write good SQL, and a wrong query can pass forever, hence reruns (10.8).',
      ],
    },
    {
      name: 'Deep dive: running jobs and routing alerts',
      points: [
        'Running a job (10.5.1): at each interval, run the query, then the condition on its result, and store the result in SQL for the UI. Acing also suggests a Function-as-a-Service platform for built-in scaling, with safeguards such as the 15-minute query limit and suspending a job whose result is invalid.',
        'Option 1: the batch ETL service, which runs the audit, also triggers the alert. Alerting is then split: the ETL service sends alerts while the backend reads their history, so both carry alerting configuration, and future maintainers may debug the wrong service first.',
        'Option 2 (Acing’s first choice): the job only computes a Boolean and sends it to the backend, which owns every call to the alerting service. Risk: the backend host crashes after receiving a failure and before alerting, and the alert is lost.',
        'Fix A: make the ETL-to-backend call blocking, with the backend returning 200 only after the alert is sent, and rely on Airflow’s retries. But the ETL service is then still effectively sending the alert, and the two services are tightly coupled.',
        'Fix B: the ETL service produces results to a partitioned Kafka topic; backend hosts consume their partitions and checkpoint each (possibly in SQL). A host that dies after alerting but before checkpointing replays the result, so the alerting service must deduplicate.',
        'Decision: fix B with idempotent result inserts, and alerts fired from recorded failures (Acing’s variant: a monitoring service watches the results in SQL) with run IDs as dedup keys. Cost: Kafka plus deduplication logic, and an alert can arrive late after a crash, but it is not silently dropped.',
      ],
    },
    {
      name: 'Deep dive: constraints on queries',
      points: [
        'Why constrain (10.6): queries are the most expensive, longest-running work here. One heavy query takes capacity and latency from every user of a shared database (each connection holds a thread, so a bounded thread pool caps concurrency); cloud databases bill by usage; and an hourly query must finish within its hour.',
        'Time limits: 10 minutes when authoring, 15 when running. On save, the backend runs the query and accepts it only under 10 minutes, which trains users to stay well inside the runtime cap. The asynchronous alternative (save, run, then email or chat the verdict) makes owners reluctant to touch working queries.',
        'At runtime: past 10 minutes, send the owners a low-urgency warning; past 15, kill the query, disable the job until an owner edits and revalidates it, and send a high-urgency alert.',
        'Check the query as it is typed: only tables with partition keys, a filter on the partition key (perhaps capping how many values), no JOINs, and the execution plan with links to tuning guides. The backend learns partition keys by running DESCRIBE on the target database.',
        'Tension (our observation): the no-JOIN rule forbids Acing’s own cross-table check (sales_na joined to country_codes). Allow joins only to small dimension tables, or run two queries and compare them in the condition.',
        'Decision: authoring-time checks, a 10-minute trial run and a 15-minute kill switch, all in the first release, because users who already run expensive queries resist new limits (10.6.3). Cost: some legitimate audits are rejected or must be rewritten, and saving a job can take minutes.',
      ],
    },
    {
      name: 'Deep dive: too many simultaneous queries',
      points: [
        'Cap concurrency (10.7): limit how many queries run at once per database. When a user submits a job, the backend counts queries already scheduled for that time on that database and alerts our developers as the count nears capacity, estimated by load testing.',
        'Watch the queue: measure how long each query waits before it starts, and send a low-urgency alert past 30 minutes or another benchmark we choose.',
        'Move the cap down a layer: the databases are shared, so the concurrency limit is a cross-cutting concern that belongs in a shared database query service that every service queries through, not in the auditing service (Acing’s revised architecture).',
        'Skip doomed work: before running a query, the ETL service asks the alerting service, through our backend, whether the job already has an unresolved alert; if so, it skips the run.',
        'Spread the schedule (our suggestion): at the estimated midnight burst, 9,000 jobs × 1 min ÷ 100 slots = 90 minutes of queueing, so give each daily job a start time spread across a window after its table’s data is ready instead of letting everyone pick 00:00.',
        'Decision: per-database caps in the shared query service, wait-time alerts, capacity checks at submission and staggered start times. Cost: a busy database delays audits past their scheduled time, and the query service becomes a dependency every team shares.',
      ],
    },
    {
      name: 'Deep dive: schema metadata and pipeline audits',
      points: [
        'Templates from metadata (10.8): filters usually sit on partition columns, so the UI suggests them, or a query over just the latest partition. Once a partition passes, stop auditing it, but allow manual reruns or a few scheduled ones, since an audit can pass because of its own bug.',
        'Freshness: auditing a table before its data lands wastes queries and raises false alerts, so owners declare freshness SLAs, how often new rows arrive, in the query service or a metadata catalog such as Amundsen, DataHub or Metacat, and audits wait for them.',
        'Incidents and schema changes: the metadata platform records a table’s failed audits, the query service warns anyone querying it, and users can subscribe to its problems. A renamed column is rewritten in job queries; a dropped column disables its jobs and alerts their owners.',
        'Pipelines (10.9): each task in a DAG writes tables the next stage reads, so jobs gain pipeline_name and level. When an audit fails, disable downstream audits and every other job on that table (plus their downstream jobs), and send high-urgency alerts to all their owners.',
        'Stop the spread: mark the table bad in the metadata platform so pipelines that read it skip downstream tasks (Airflow trigger rules), and machine-learning pipelines do not run experiments on bad data. Inserting a task between levels makes the backend renumber the downstream levels.',
        'Decision: audit by partition behind freshness gates, and propagate failures down the pipeline graph. Cost: one bad upstream table halts every downstream job and pages many owners at once, so alert deduplication (10.12) becomes necessary, and the metadata platform is one more shared system.',
      ],
      diagram: `Level 1        Level 2        Level 3
   A ──┬────────► B ────────────► D
       └────────► C
B’s audit fails ─► disable D’s audit and other jobs that read B’s table
                ─► high-urgency alerts to the owners of every disabled job
                ─► mark B’s table bad: downstream tasks and ML jobs skip it`,
    },
    {
      name: 'Scaling and other audits',
      points: [
        'Where scale bites (10.5.1, 10.12): request traffic is tiny, so the scaling problems live in the shared batch ETL service and the alerting service, each a design of its own that needs an event-streaming platform such as Kafka.',
        'Execution: generated jobs are just functions, so a FaaS platform can run validations with built-in scaling while the query service’s caps protect the databases.',
        'Cross-data-center audits (10.11): the same data often lives in several data centers, so sampling tests compare a random subset across them instead of scanning everything.',
        'Upstream vs downstream (10.11): after copying data between tables, as in a migration (Acing 7.7), compare the latest partitions of source and destination, for example row counts and checksums (our example). DDIA’s end-to-end point: one check across the whole path covers every disk, network and service in between.',
        'Event-triggered audits (10.12): count the rows each write changes and run a test after a set number of changes, so busy tables are checked sooner and idle ones not at all; Acing 2.5 also allows streaming audit jobs over newly written data. For derived tables, DDIA suggests rerunning the derivation and comparing outputs.',
        'At 10× (100,000 jobs, ~4 runs/s; our arithmetic): still trivial traffic, but ~230 queries in flight at a 1-minute average, so per-database query capacity and alert fan-out give out first.',
      ],
    },
    {
      name: 'Failure handling',
      points: [
        'Backend host crash: results wait in Kafka; another host takes over the partition, resumes from its last checkpoint and replays, and keyed inserts plus alert deduplication absorb the repeats (10.5.2).',
        'Alert task failure: alerting is a separate Airflow task, so it retries (one retry after 5 minutes in Acing’s template) without rerunning the expensive validation; Airflow emails the owner if the job itself fails.',
        'Query failure or timeout: record the reason (timeout or execution error) on the run and alert the owners; after a 15-minute kill the job stays disabled until it is fixed (10.6.1, 10.10).',
        'Flaky audits (10.12): a job fails, then passes when its owner reruns it while troubleshooting. Keep each run’s exact query, partition, row counts and timings so the two runs can be compared (our suggestion).',
        'Upstream failure: downstream audits are disabled rather than run on bad input, and their owners are told why (10.9); unresolved alerts also suppress reruns that would only fail again (10.7).',
        'Our own outage: audits are idempotent reads, so missed intervals can simply run late; Airflow can backfill them (general practice), but Acing’s template sets catchup=False, so backfill must be switched on deliberately.',
      ],
    },
    {
      name: 'Logging, monitoring and alerting',
      points: [
        'Shown to users (10.10): each job’s current status (started, in progress, succeeded, failed) with its time; failed queries with the reason, such as a timeout or an execution error; and alerts when upstream jobs fail.',
        'Query health: each query’s duration against a benchmark, wait time before it starts (low-urgency past 30 minutes), and simultaneous queries per database against capacity (10.6–10.7).',
        'Service health: 1-second P99 and 4xx and 5xx rates for our endpoints and for calls to external services; traffic above the load-tested limit; high CPU, memory or I/O; storage in our SQL database if we run it ourselves.',
        'Urgency (Acing): 4xx responses page at high urgency, because between internal services a 4xx means a caller is sending bad requests; other problems go out at low urgency. Failed audits are low or high urgency by requirement (Acing 2.5).',
        'Alert deduplication (10.12): one broken table can fail many jobs that alert the same person, so group alerts by table and incident, and decide which grouping lives in the auditing service and which in the shared alerting service.',
        'Meta-audits (our addition): count disabled jobs, jobs that never ran, and audits that have never failed; a job that always passes may be testing nothing.',
      ],
    },
    {
      name: 'Wrap-up',
      points: [
        'Decisions: an audit is a query plus a condition on its result, with owners and a schedule; generated validation.py files run on a shared Airflow-like batch ETL service; results flow through Kafka to the backend, into SQL and the logging service; alerts fire from recorded failures with deduplication.',
        'Guardrails: 10-minute trial runs, 15-minute kills, partition-key filters and no JOINs, per-database caps in a shared query service, freshness gates, and all of it from the first release.',
        'Tradeoffs accepted: no high availability, alerts that can be late but not lost, some legitimate but expensive audits rejected, and whole pipelines halted when one table fails.',
        'Open topics (10.12): helping owners find a failure’s cause, not just its existence; finding duplicate or similar jobs; generating the Airflow code with one task per query (a coding exercise); and deciding where alert deduplication lives.',
        'The wider case (DDIA ch. 12): systems that keep auditing themselves catch silent corruption before it spreads, much as automated tests catch regressions, so teams can change code and storage with less fear.',
      ],
    },
  ],
  summary:
    'A database batch auditing service lets owners define fewer than 10,000 periodic audits, each a SQL, Hive or Trino query plus a condition on its result, such as “yesterday has at least one row” or “no user made more than 5 purchases”, and alerts them when one fails. Audits catch silent errors that request validation, constraints and replication miss: rows written by old bugs, duplicates and missing data. The backend fills a validation.py template and registers it with a shared Airflow-like batch ETL service, which runs each query through a shared query service and publishes the result to Kafka; backend consumers checkpoint per partition and record results idempotently in SQL, and alerts fire from recorded failures with deduplication, late but never lost. Queries get a 10-minute trial run on save, a 15-minute kill at runtime, partition-key filters, no JOINs and per-database concurrency caps. A failed audit disables downstream audits in its pipeline, and freshness SLAs stop audits from running before data lands.',
};

export const practice = {
  prompt:
    'Design a shared service that audits database tables on a schedule. Owners define fewer than 10,000 jobs, each a SQL, Hive or Trino query plus a condition on its result, run every minute, hour or day, and a failed audit alerts the owners. Each query must finish within 15 minutes and each job within 6 hours.',
  stages: [
    {
      q: 'What does an audit job contain, and what must the service do?',
      sample:
        'An audit job has a schedule (minute, hour, day or custom), owners, a validation query in SQL or a dialect such as HiveQL or Trino, and a condition on the query’s result, for example that yesterday has at least one row. Users create, edit and delete jobs, view past and running jobs with their errors and results, and see each alert’s history, including when it was resolved. A failed audit alerts the owners, a job must finish within 6 hours and a query within 15 minutes, and only owners may change a job. There are fewer than 10,000 jobs, the UI is the only reader, and high availability is not required.',
      keywords: [
        ['schedule', 'interval', 'cron'],
        ['owner', 'owners'],
        ['query', 'sql'],
        ['condition', 'conditional'],
        ['alert', 'alerts'],
        ['15 minutes', '6 hours', 'time limit'],
      ],
    },
    {
      q: 'Estimate the load. Where is the real pressure?',
      sample:
        'If a tenth of 10,000 jobs run hourly and the rest daily, that is about 33,000 runs a day, under one run per second, and run records at about 1 KB each add only 33 MB a day. The pressure is concurrency on shared databases: at a one-minute average query, Little’s law gives about 23 queries in flight, and about 340 if every query ran its 15-minute cap. If 9,000 daily jobs all start at midnight with 100 query slots, the queue takes 90 minutes to drain, so start times must be staggered.',
      keywords: [
        ['33,000', 'runs a day'],
        ['little’s law', 'in flight', 'concurrent'],
        ['cap', '15 minute'],
        ['midnight', 'burst', 'stagger'],
        ['33 mb', 'storage'],
      ],
    },
    {
      q: 'Which APIs and tables does the service need?',
      sample:
        'Owners call POST, GET, PUT and DELETE on /jobs with the schedule, owners, database type, queries and condition, plus a check endpoint that rejects queries without a partition-key filter or with JOINs and shows the execution plan. GET /jobs/{id}/runs returns the run history, and alert history comes from the shared alerting service. In SQL, job_config holds the job definition and cron expression, an owner table maps job IDs to owner IDs, and a runs table records status, timings, the condition result and errors, with a checkpoint table for Kafka offsets. The generated validation.py files live in the batch ETL service.',
      keywords: [
        ['/jobs', 'jobs'],
        'job_config',
        ['owner table', 'owner_id'],
        ['runs table', 'run history'],
        ['checkpoint', 'offset'],
        ['validation.py', 'template'],
      ],
    },
    {
      q: 'Walk through the architecture from creating a job to an alert.',
      sample:
        'The UI calls our backend, which fills a validation.py template with the user’s queries and condition and registers it with a shared, Airflow-like batch ETL service. At each interval the ETL service runs the query through a shared database query service against SQL, Hive, Trino or Spark, evaluates the condition and publishes the result to a Kafka topic. Backend hosts consume their partitions, write results to SQL and the logging service and checkpoint, and recorded failures trigger the shared alerting service. Authentication goes through OpenID Connect, and the UI shows run and alert history.',
      keywords: [
        ['batch etl', 'airflow'],
        ['template', 'validation.py'],
        ['kafka', 'topic'],
        ['alerting service', 'alert'],
        ['query service', 'database query service'],
        ['openid connect', 'authentication'],
      ],
    },
    {
      q: 'How do you stop audit queries from overloading the shared databases?',
      sample:
        'Each query must finish within 10 minutes when the owner saves it and within 15 minutes at runtime; past 10 minutes the owners get a low-urgency warning, and past 15 the query is killed, the job disabled and a high-urgency alert sent. While the user types, the UI rejects queries without a partition-key filter or with JOINs and shows the execution plan. A shared query service caps simultaneous queries per database, the backend checks scheduled concurrency when a job is submitted, and we alert when a query waits more than 30 minutes. These limits ship in the first release, because users resist constraints added later.',
      keywords: [
        ['10 minutes', '15 minutes'],
        ['partition key', 'partition'],
        ['join', 'joins'],
        ['execution plan', 'explain'],
        ['simultaneous', 'concurrent', 'cap'],
        ['first release', 'early'],
      ],
    },
    {
      q: 'How do you make sure a failed audit is never silently lost, and what happens when an upstream table fails in a pipeline?',
      sample:
        'If the batch ETL service sent alerts itself, alerting would be split across two services, so the job only emits a pass or fail result to a partitioned Kafka topic. Backend hosts consume it, record results with inserts that ignore duplicates and checkpoint per partition, so a crashed host’s results are replayed rather than lost, and the alerting service deduplicates by run ID. In a pipeline, a failed audit disables downstream audits and other jobs on that table, alerts all their owners at high urgency and marks the table as bad in the metadata platform, so downstream tasks and ML pipelines do not consume bad data. The cost is late, possibly duplicate alerts and halted pipelines.',
      keywords: [
        ['kafka', 'topic'],
        ['checkpoint', 'checkpointing'],
        ['deduplicate', 'dedupe', 'duplicate'],
        'downstream',
        ['metadata', 'metadata platform'],
        ['high urgency', 'alert'],
      ],
    },
  ],
  summary:
    'I would treat each audit as a scheduled query plus a condition on its result, owned by the people who get alerted. With fewer than 10,000 jobs the traffic is tiny, so the design centers on protecting shared databases and never losing an alert. The backend fills a validation.py template and registers it with a shared Airflow-like batch ETL service, which runs queries through a shared query service with per-database concurrency caps and publishes pass or fail results to Kafka. Backend consumers checkpoint per partition, record results idempotently in SQL and the logging service, and alerts fire from recorded failures with deduplication. Queries get a 10-minute trial run on save, a 15-minute kill at runtime, partition-key filters and no JOINs. A failed audit disables downstream audits in its pipeline, and freshness SLAs keep audits from running before data lands.',
};
