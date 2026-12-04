/** Module 12 — APIs & Real-Time. API styles, REST resource design, pagination, versioning, webhooks and pushing updates to clients. */
export default {
  id: 'apis-realtime',
  title: 'APIs & Real-Time',
  summary: 'Choose an API style, design resources and pagination that scale, and push updates to clients in real time.',
  cards: [
    {
      id: 'api-paradigms',
      title: 'REST, RPC and GraphQL',
      difficulty: 'medium',
      meaning:
        'Three styles for exposing a service over the network. REST models resources identified by URLs and manipulated with HTTP methods, usually with JSON bodies; RPC exposes procedures that clients call like functions, typically with a schema-defined binary encoding such as gRPC’s Protocol Buffers; GraphQL exposes one endpoint and a typed schema, and each client query names exactly the fields it wants.',
      why: 'The style decides who pays for efficiency, evolution and caching. REST gets HTTP caching, curl-level debuggability and universal tooling; RPC gets compact messages, generated clients and explicit compatibility rules; GraphQL lets each client fetch what a screen needs in one round trip. The wrong choice costs bandwidth and chattiness, or operational complexity nobody needed.',
      when: 'At the API step of every design. Public and partner APIs default to REST; high-volume calls between internal services suit gRPC; GraphQL fits product clients (web, mobile) that combine many entities per screen and change often. Pushing updates to clients is a separate decision (WebSocket, SSE).',
      example:
        'A ride-hailing company exposes REST to partners (GET /v1/rides/{id}, cacheable and testable with curl), uses gRPC between its pricing, dispatch and maps services, where Protocol Buffers shrink each message and generated stubs enforce the contract, and runs a GraphQL layer for its mobile app, so the trip screen fetches ride, driver, car and ETA in one request instead of four.',
      types: [
        'REST: resources, HTTP methods, JSON',
        'RPC: gRPC (Protocol Buffers over HTTP/2), Thrift',
        'GraphQL: typed schema, client-selected fields',
        'SOAP: XML with WSDL (legacy enterprise)',
        'WebSocket for bidirectional push',
      ],
      tradeoffs:
        'REST costs over-fetching or under-fetching (several round trips per screen), has no built-in schema or documentation (OpenAPI is bolted on) and no standard versioning. RPC’s binary encoding is efficient but harder to inspect and monitor, and outside clients must keep updating schema files. GraphQL moves query cost to the server: nested queries need depth and cost limits, HTTP caching mostly stops working, and per-endpoint analytics blur (Acing).',
      phrase:
        'I’d expose REST to partners for caching and easy debugging, use gRPC between internal services for compact typed messages, and add GraphQL only if mobile screens need many entities per request.',
      hook: 'Resources, procedures or queries.',
      tldr: 'REST for public resources and caching, RPC for efficient internal calls, GraphQL for client-shaped reads; all are network calls, not local ones.',
      details: [
        'REST (Acing): simple to learn and debug with curl or a REST client, and resources should be declared cacheable (Cache-Control max-age, ETag with If-None-Match, Last-Modified), which cuts latency and load and keeps a resource readable while the service is down. Its gaps: no integrated documentation (add OpenAPI), no standard versioning (/v2 by convention) and no single specification.',
        'RPC (Acing, DDIA): gRPC, Thrift and Avro RPC define endpoints in schema files from which clients are generated. Protocol Buffers are far smaller than repetitive JSON (DDIA’s sample record takes 33 bytes vs 81), and the schema rules make backward and forward compatibility explicit. Costs: binary traffic is harder to inspect, and external clients must keep up with schema files, so DDIA notes REST dominates public APIs while RPC serves calls inside one organization.',
        'GraphQL (Acing): the client states exactly which fields it wants, avoiding under-fetching (several requests) and over-fetching (bloated responses), and the schema doubles as documentation. Costs: a steeper learning curve, JSON only, harder security, analytics that no longer map to endpoints, and Acing’s warning that an external GraphQL API resembles letting clients run SQL, so cap query depth and cost.',
        'Remote is not local (DDIA): a network call can be lost or time out with an unknown outcome, so retries need idempotence; its latency ranges from under a millisecond to seconds; arguments must be encoded into bytes, and types differ across languages (JavaScript loses integer precision above 2^53). Part of REST’s appeal is that it does not pretend to be a function call; newer RPC frameworks expose futures and streams for the same reason.',
        'Choosing (Acing): startups usually pick REST for simplicity, large organizations gain from RPC’s efficiency and compatibility rules, GraphQL is newer and suits complex client-driven reads, and WebSocket covers bidirectional real-time traffic. Many systems mix them: REST or GraphQL at the edge, gRPC inside.',
      ],
      quiz: {
        q: 'A mobile app’s home screen makes 7 REST calls (profile, feed, notifications, friends and more) and uses about a third of the fields each returns, so it loads slowly on cellular networks. Which change targets this most directly?',
        choices: [
          'Switch the internal service calls from REST with JSON to gRPC',
          'A GraphQL or BFF layer that returns exactly the fields the screen needs',
          'Add Cache-Control headers so that the 7 responses are cached on the phone',
          'Version the endpoints under /v2 with smaller response bodies for mobile',
        ],
        answer: 1,
        why: 'The cost is 7 round trips plus unused fields: under-fetching and over-fetching at once. One GraphQL query, or a backend-for-frontend endpoint, returns exactly what the screen needs in one request. gRPC between internal services does not change the phone’s round trips, caching helps only repeat views of unchanged data, and slimmer /v2 responses still need 7 requests.',
      },
      refs: [
        { src: 'acing', ch: 6, sec: '6.7' },
        { src: 'ddia', ch: 4, sec: 'Dataflow Through Services: REST and RPC' },
        { src: 'ddia', ch: 4, sec: 'Thrift and Protocol Buffers' },
      ],
    },
    {
      id: 'realtime-delivery',
      title: 'Polling, long polling, WebSocket and SSE',
      difficulty: 'medium',
      meaning:
        'Ways for a server to get new data to a client when HTTP is client-initiated. Short polling asks on a fixed interval; long polling holds each request open until data arrives or a timeout passes; a WebSocket upgrades one HTTP connection into a persistent, bidirectional channel; Server-Sent Events (SSE) keep one HTTP response open and stream events from server to client only.',
      why: 'The server cannot simply send a chat message, a price tick or a “file changed” notice on its own. The mechanism sets cost and latency: polling wastes requests on empty answers, long polling and SSE suit one-way updates, and WebSockets give the lowest latency in both directions at the price of stateful servers holding millions of connections.',
      when: 'Chat and multiplayer (WebSocket); live location, ride tracking, dashboards and price feeds (WebSocket or SSE); notices of infrequent changes such as file sync (long polling or SSE); status checks on long jobs (polling). Sign-up, login and profile calls stay plain request/response HTTP even in a chat app (Xu).',
      example:
        'Xu’s chat system keeps one WebSocket per online device on stateful chat servers, and service discovery (ZooKeeper) assigns each user a server at login. At 1 M concurrent users and roughly 10 KB of server memory per connection, connections need about 10 GB, and after a reconnect each device fetches messages with IDs above its cur_max_message_id. Xu’s Google Drive uses long polling instead, because file-change notices are one-way and infrequent.',
      types: [
        'Short polling at a fixed interval',
        'Long polling (request held until data or timeout)',
        'WebSocket (HTTP upgrade, full duplex)',
        'Server-Sent Events (one-way stream over HTTP)',
        'Mobile push notifications for offline devices',
      ],
      tradeoffs:
        'Polling is simple and stateless but spends most requests on empty answers and adds up to one interval of delay. Long polling cuts the waste but still reconnects after every message or timeout, and the server holding a client’s request may not be the one that has its message. WebSockets and SSE need stateful servers, a registry of which server holds each user, draining on deploys, and protection against reconnect storms when a server dies.',
      phrase:
        'For chat I’d use WebSockets on a stateful connection tier, with a registry mapping users to servers, heartbeats for presence, and sync by last message ID on reconnect; everything else stays plain HTTP.',
      hook: 'Ask, wait, or keep the line open.',
      tldr: 'Poll for rare checks, long-poll or SSE for one-way updates, WebSocket for bidirectional real time, always with reconnect and catch-up.',
      details: [
        'Polling vs long polling (Xu): polling spends server resources answering “no” most of the time. Long polling holds the request until messages arrive or a timeout passes, then the client reconnects at once, but Xu lists three drawbacks: with round-robin balancing the server holding the poll may not be the one that received the message, a server cannot easily tell that a client disconnected, and idle users still reconnect after every timeout.',
        'WebSocket (Xu, Acing): the client opens an HTTP connection and upgrades it through a handshake; the connection is then persistent and bidirectional and, on port 80 or 443, usually passes firewalls. It is stateful: a message must reach the server holding the recipient’s connection, so chat servers form a stateful tier with a registry or pub/sub layer routing messages to the right server, and Acing notes that open connections make the tier less scalable than stateless REST.',
        'Server-Sent Events: DDIA groups SSE (the browser’s EventSource API) with WebSockets as ways for a server to push changes over an open connection. Xu’s maps design weighs the two and picks WebSocket because some features need traffic in both directions, and rules out mobile push for live updates because iOS caps its payload at 4,096 bytes and it does not reach web apps. SSE’s automatic reconnect with a Last-Event-ID header comes from the web standard, not the books.',
        'Reconnect and catch up: connections drop constantly (tunnels, network changes, deploys), so treat the push channel as a hint and the store as the truth. Xu’s devices each keep cur_max_message_id and fetch newer messages on reconnect, which DDIA likens to a consumer resuming from its offset. Presence uses heartbeats: Xu’s client sends one every 5 s and is marked offline only after none arrive for 30 s, so brief drops do not flicker the status.',
        'Operating the connection tier: Xu cites over 1 million open connections per machine on Dropbox’s long-poll notification servers, and when one dies, its clients must reconnect elsewhere, which is slow; jittered backoff on reconnect keeps them from stampeding. Xu Vol. 2 drains WebSocket servers before removing them, since they are stateful.',
      ],
      quiz: {
        q: 'A file-sync product must tell desktop clients within a few seconds that a file changed elsewhere. Changes are rare (a few per user per hour), and clients never send data on this channel. Which delivery mechanism fits best?',
        choices: [
          'Short polling every second, since it keeps every server stateless',
          'A WebSocket per client, since only full-duplex links are real-time',
          'Long polling or SSE: one held connection, answered when a change happens',
          'Mobile push notifications carrying the full contents of each change',
        ],
        answer: 2,
        why: 'One-way, infrequent notices need a held connection that the server answers when something changes, which long polling (Xu’s Google Drive, Dropbox) or SSE provides. Polling every second sends thousands of empty requests per real change, a WebSocket works but adds two-way machinery nobody uses, and push payloads are small (4,096 bytes on iOS) and built for phones, not desktop sync clients.',
      },
      refs: [
        { src: 'xu1', ch: 12, sec: 'Long polling' },
        { src: 'xu1', ch: 12, sec: 'WebSocket' },
        { src: 'xu2', ch: 3, sec: 'Delivery protocols' },
        { src: 'xu1', ch: 15, sec: 'Notification service' },
      ],
    },
    {
      id: 'rest-api-design',
      title: 'Designing REST APIs',
      difficulty: 'easy',
      meaning:
        'Modeling an API as resources (plural nouns such as /v1/orders/{id}) acted on by standard HTTP methods, with status codes that say what happened, query parameters for filtering, sorting and paging, and explicit handling for retries and long-running work.',
      why: 'The API is the contract every later box in the design serves; Acing has you draft it from the functional requirements and check that it covers them. Consistent nouns, methods and status codes let clients, caches, gateways and retry logic behave correctly without special cases, while a sloppy API (verbs in paths, 200 for errors) breaks all of them.',
      when: 'Early in every design, in under five minutes (Acing): list the endpoints for the core use cases with methods, path and query parameters and the main fields. Revisit when a requirement adds asynchronous processing, bulk operations or a new kind of client.',
      example:
        'An order API: POST /v1/orders with an Idempotency-Key returns 201 Created and a Location header; GET /v1/orders?status=shipped&sort=-created_at&limit=20 lists orders; GET /v1/orders/{id} returns 200 or 404; PATCH /v1/orders/{id} updates fields; DELETE returns 204. POST /v1/orders/{id}/refunds starts an asynchronous refund and returns 202 Accepted with /v1/refunds/{rid} to poll for its status.',
      types: [
        'Collections and items: /orders, /orders/{id}',
        'Sub-resources: /orders/{id}/items',
        'Methods: GET, POST, PUT, PATCH, DELETE',
        'Query parameters: filter, sort, fields, pagination',
        'Async jobs: 202 Accepted plus a status resource',
        'Action resources for non-CRUD verbs (/refunds, /cancellation)',
      ],
      tradeoffs:
        'Strict resource modeling forces awkward nouns for actions (cancel, merge, retry) and leaves clients making several calls per screen. Fine-grained resources are flexible but chatty; coarse ones are efficient but tie clients to one shape. Async 202 flows add a status resource, polling or callbacks, and states that clients must handle. Rich filtering and sorting invite expensive queries that need indexes and limits.',
      phrase:
        'I’d model orders as resources: POST to create with an idempotency key and 201, GET with filters and cursor pagination, PATCH to update, and 202 plus a status URL for refunds that finish asynchronously.',
      hook: 'Nouns in the path, verbs in the method.',
      tldr: 'Plural nouns, standard methods, honest status codes, query parameters for lists, keys on POST and 202 for slow work.',
      details: [
        'Methods (HTTP standard): GET reads and is safe; PUT replaces a resource and DELETE removes one, both idempotent; POST creates or triggers and is not idempotent, so it takes an Idempotency-Key header (as in Xu’s payment API); PATCH applies a partial update. Never change state on GET: crawlers, prefetchers and caches call it freely.',
        'Status codes worth knowing (HTTP standard): 200 OK, 201 Created (with Location), 202 Accepted (queued, not done), 204 No Content; 400 malformed input, 401 not authenticated, 403 authenticated but not allowed, 404 not found, 409 conflict (version mismatch, duplicate), 429 too many requests (Xu’s rate limiter, with a retry-after header); 500 server bug, 503 temporarily unavailable or overloaded. Clients retry 429, 503 and timeouts, never 400 or 403.',
        'Async work: Acing notes that many requests need only an acknowledgment, such as a tax payment processed minutes or hours later. Return 202 with a status resource the client can poll or a webhook it registered; Xu’s payment flow shows the user a pending status and a page to check progress when the PSP takes hours.',
        'Lists and values: filter and sort with query parameters (Acing’s GET /post?search=… plus filters such as price range and item condition), cap the page size and paginate with a cursor. Xu’s payment API keeps money amounts as strings, because floating-point numbers can round differently across protocols and serializers.',
        'In the interview (Acing): spend under five minutes drafting GET, POST, PUT and DELETE endpoints with path and query parameters, then check them against the functional requirements, and mention common endpoints such as GET /health, signup and login without dwelling on them. Send authentication as a bearer token in a header, never in the URL, where it ends up in logs (general practice).',
      ],
      quiz: {
        q: 'POST /v1/videos/{id}/transcode starts a job that takes 2–10 minutes. What should the endpoint return?',
        choices: [
          '200 OK after the job finishes, holding the request open until then',
          '201 Created with the transcoded file’s URL, filled in once it is ready',
          '204 No Content immediately, and the client refreshes the video later',
          '202 Accepted with a job resource the client can poll or be notified about',
        ],
        answer: 3,
        why: '202 Accepted says the work was queued, not done, and a job resource such as /v1/jobs/{jid} gives the client a status to poll or a callback to wait for. Holding a request open for 10 minutes ties up connections and fails at the first proxy timeout, 201 claims a resource that does not exist yet, and 204 leaves the client nothing to track.',
      },
      refs: [
        { src: 'acing', ch: 2, sec: '2.2' },
        { src: 'xu2', ch: 11, sec: 'APIs for payment service' },
        { src: 'acing', ch: 7, sec: '7.2' },
        { src: 'acing', ch: 3, sec: '3.2' },
      ],
    },
    {
      id: 'pagination',
      title: 'Pagination: offset vs cursor',
      difficulty: 'medium',
      meaning:
        'Returning a large result set in pages. Offset pagination asks for LIMIT n OFFSET k; cursor (keyset) pagination returns an opaque cursor encoding the sort key of the last item, and the next request asks for items after that key, so an index can seek straight to it.',
      why: 'Feeds, message histories, search results and object listings can hold millions of rows, far too many to send at once. Offset paging slows down as k grows, because the database still reads and discards the skipped rows, and pages shift when rows are inserted or deleted between requests, so users see duplicates or miss items.',
      when: 'Every list endpoint: feeds and timelines, chat history, order lists, search results, admin tables, sync APIs that fetch everything changed since a point, and listings over sharded stores.',
      example:
        'A feed endpoint returns 20 posts sorted by (created_at DESC, id DESC) plus next_cursor, an opaque base64 string encoding the last post’s created_at and id. The next call runs WHERE (created_at, id) < (:t, :id) ORDER BY created_at DESC, id DESC LIMIT 20, an index seek that costs the same on page 1 or page 5,000. With OFFSET 100,000 the database would first read and discard 100,000 rows, and a post inserted at the top would shift every page by one.',
      types: [
        'Offset and limit (page numbers)',
        'Keyset or cursor (seek after the last key)',
        'Opaque cursor token (encoded sort key and filters)',
        'Page versioning (Acing)',
        'Since-ID sync (fetch IDs above the last seen)',
        'Per-shard cursors for scatter-gather listings',
      ],
      tradeoffs:
        'Cursors are fast and stable under inserts but cannot jump to page N or show a total count cheaply, need a unique indexed sort key (append the ID as a tiebreaker), and must be reissued when filters or sort order change. Offsets support “page 37 of 120” and arbitrary jumps but slow down linearly and shift under writes. Sharded listings need one position per shard in the cursor, or a denormalized listing table (Xu).',
      phrase:
        'I’d paginate the feed with an opaque cursor encoding (created_at, id) of the last item, so each page is an index seek and inserts don’t shift pages; offsets only for small admin tables.',
      hook: 'Remember where you stopped, not how far.',
      tldr: 'Offsets are simple but slow and unstable deep in a list; cursors seek past the last key and stay correct under inserts.',
      details: [
        'Page drift (Acing): a user views page 1 of a thumbnail grid, 10 per page; a new thumbnail arrives at the top, and page 2 now returns items 10–19 instead of 11–20, repeating one. Acing’s page_version parameter works only when items are added or removed at the head of the list; its better fix sends the current last item (previous_last) or first item (previous_first) to fetch the next or previous page, which is keyset pagination.',
        'Offset cost (database behavior, not from the books): rows skipped by OFFSET are still read and discarded, so OFFSET 100,000 LIMIT 20 touches about 100,020 rows and every deeper page is slower; a keyset query seeks the index to the last key and reads 20.',
        'Cursors (Xu Vol. 2): the server returns a cursor with each page, the client sends it back for the next one, and a special cursor marks the end of the listing. Keep it opaque, an encoded (ideally signed) sort key plus filter parameters, so clients cannot fabricate positions and the server can change the encoding later.',
        'Stable sort keys: sort on a unique key, or append the ID as a tiebreaker; created_at alone repeats or skips rows that share a timestamp. Xu’s chat sync is the same idea: each device keeps cur_max_message_id and fetches messages with larger IDs, which works because message IDs are unique and increase over time.',
        'Sharded listings (Xu Vol. 2): when object metadata is sharded, each listing page gathers results from every shard, sorts them and returns 10, so every shard stops at a different offset and the cursor must carry one offset per shard, hundreds of them. Xu’s fix copies the listing data into a separate table sharded by bucket ID, so listing one bucket is a single-shard query.',
      ],
      quiz: {
        q: 'A feed API uses ?page=N with 20 posts per page. Users scrolling a busy feed report seeing the same post twice, and loading page 5,000 takes several seconds. Which change fixes both?',
        choices: [
          'A cursor holding the last post’s (created_at, id), read with an index seek',
          'Cache every page for 5 minutes so that repeated page loads are served fast',
          'Raise the page size to 200 so that users need far fewer page requests',
          'Add an index on created_at so that the OFFSET query plan runs faster',
        ],
        answer: 0,
        why: 'Both symptoms come from OFFSET: new posts push existing ones down a page (duplicates), and the database reads and discards every skipped row (slow deep pages). A keyset cursor resumes right after the last item seen and seeks the index directly. Caching serves stale pages without fixing the shift, bigger pages only reduce the number of requests, and with an index the database still steps through every skipped entry.',
      },
      refs: [
        { src: 'acing', ch: 12, sec: '12.7' },
        { src: 'xu2', ch: 9, sec: 'Listing objects in a bucket' },
        { src: 'xu1', ch: 12, sec: 'Message synchronization across multiple devices' },
      ],
    },
    {
      id: 'api-versioning',
      title: 'API versioning and compatibility',
      difficulty: 'medium',
      meaning:
        'Changing an API without breaking clients that still run old code. Compatible changes, such as adding optional fields or parameters, ship in place; breaking changes, such as removing or renaming fields or changing types or meaning, need a new version that runs side by side with the old one until its clients have migrated.',
      why: 'Servers deploy in minutes, but clients do not: mobile apps stay on old versions for months and partners upgrade when they choose, so a breaking change silently breaks whoever has not upgraded. DDIA notes that a provider often cannot force external clients to upgrade, so compatibility may have to last indefinitely.',
      when: 'Every public, partner or mobile API, every RPC or event schema shared between services, and any change that removes, renames or retypes a field, changes a default, tightens validation or changes error codes.',
      example:
        'To split name into first_name and last_name, v1 responses add the two new fields alongside name, a compatible addition, and a /v2 path drops name. Gateway logs show 18% of v1 traffic comes from app versions older than 5.2, so v1 gets a sunset date 12 months out, deprecation headers and emails to the remaining API keys, and is removed only when its traffic falls to near zero.',
      types: [
        'Additive, backward-compatible change (no new version)',
        'Version in the URL path (/v1, /v2)',
        'Version in a header (Accept media type)',
        'Per-client version pinned on the server',
        'Deprecation window with usage tracking and a sunset date',
        'Consumer-driven contract tests',
      ],
      tradeoffs:
        'Every live version is code to run, test and secure, and fixes must be backported. URL versions are easy to route and to see in logs but split caches and docs; header versions keep URLs stable but are invisible in a browser and easy to forget. Long deprecation windows slow cleanup, short ones break customers, and contract tests add a CI step and shared tooling both sides must maintain.',
      phrase:
        'I’d make only additive changes within a version, put breaking changes behind /v2, track traffic per version and client, and remove v1 only after a published deprecation window and near-zero usage.',
      hook: 'Add freely; remove only by appointment.',
      tldr: 'Additive changes in place, breaking ones behind a new version, and old versions retired only when usage data says it is safe.',
      details: [
        'Who must stay compatible with whom (DDIA): for services you can assume servers upgrade before clients, so requests need backward compatibility (new servers accept old requests) and responses need forward compatibility (old clients tolerate new responses). In JSON-based REST, adding optional request parameters and new response fields usually keeps compatibility; gRPC and Thrift inherit their encodings’ field-tag rules.',
        'Where the version goes (DDIA, Acing): REST has no standard, so the common choices are a version number in the URL path or in the HTTP Accept header; for clients identified by API key, the server can store each client’s chosen version and let it change through an admin interface. Acing notes that people tolerate breaking changes in libraries far less in services, which pushes providers into /v2 and /v3 paths.',
        'What counts as breaking: removing or renaming a field, changing a type (an integer ID becoming a string), making an optional field required, tightening validation, changing an enum or a default, and changing error codes. Clients must ignore unknown fields and enum values, or even additive changes break them.',
        'Deprecation in practice (general practice): measure traffic per version and per client from gateway logs, announce dates in docs and in Deprecation and Sunset response headers (Sunset is RFC 8594), contact the remaining callers, and remove the version only when usage is near zero. Mobile apps can also enforce a minimum supported version at startup.',
        'Consumer-driven contract tests (general practice, for example Pact): each consumer publishes the requests it sends and the fields it reads, and the provider’s CI fails if a change would break any published contract. Pair them with schema-registry or OpenAPI diff checks so that breaking changes are caught before deploy rather than in production.',
      ],
      quiz: {
        q: 'A team renames the price field to amount_cents in its public REST API and deploys. Web clients, updated in the same release, work; 30% of mobile users still run last month’s app and hit checkout errors. What should the team have done?',
        choices: [
          'Shipped the rename in the same release for web and mobile clients together',
          'Forced every mobile user to update the app before using checkout again',
          'Renamed the field in a minor version and documented it in the changelog',
          'Added amount_cents alongside price and removed price only after usage fell',
        ],
        answer: 3,
        why: 'A rename breaks every client still reading price, and installed mobile apps cannot be upgraded on the server’s schedule. Adding the new field while keeping the old one is backward compatible, and the old field goes only after per-version traffic shows the old apps are gone. A coordinated release cannot reach installed apps, a forced update is a costly last resort, and a changelog entry does not make a change compatible.',
      },
      refs: [
        { src: 'ddia', ch: 4, sec: 'Dataflow Through Services: REST and RPC' },
        { src: 'acing', ch: 6, sec: '6.7' },
        { src: 'acing', ch: 6, sec: '6.6' },
      ],
    },
    {
      id: 'webhooks',
      title: 'Webhooks and callbacks',
      difficulty: 'medium',
      meaning:
        'A webhook is an HTTP callback: a consumer registers a URL with a provider, and the provider sends an HTTP request, usually a POST with a JSON event, to that URL whenever an event occurs, instead of the consumer polling for changes.',
      why: 'Many events happen on someone else’s system and schedule: a payment settles after a 3D Secure check or a manual risk review that takes hours, a repository receives a push, an email bounces. Webhooks deliver them in seconds without polling, but they arrive over the public internet from a sender that retries, so receivers must authenticate, deduplicate and reconcile.',
      when: 'Integrating with payment providers (PSP payment status), source control, messaging and email providers (delivery and bounce events), and any SaaS that reports asynchronous outcomes; also when your own platform must notify customers’ systems of events.',
      example:
        'Xu’s payment service registers a webhook URL with the PSP at setup. When a payment completes, the PSP POSTs the result; the handler verifies the signature, records the event ID, enqueues the event and returns 200 within milliseconds, and a worker updates payment_order_status. If a payment stays pending, the service can poll the PSP for it, and a nightly reconciliation against the settlement file catches anything both paths missed.',
      types: [
        'Event webhooks (thin ID-only or full payload)',
        'Per-request callback URL supplied with the call',
        'Signed payloads (HMAC with a shared secret)',
        'Provider retries with backoff and a delivery log',
        'Polling or reconciliation as the backstop',
        'Redirect URL (browser) vs webhook (server to server)',
      ],
      tradeoffs:
        'Webhooks remove polling but put a public endpoint on your system that must authenticate callers, absorb bursts and stay available, or events pile up in the provider’s retries. Delivery is at least once and unordered, so handlers need dedup and state checks, and a provider that gives up after its retry window loses events silently, which is why reconciliation or polling stays necessary. Debugging spans two companies’ logs.',
      phrase:
        'I’d verify each webhook’s HMAC signature and timestamp, store the event ID, enqueue it and return 200 at once, process it idempotently, and reconcile against the provider daily for anything missed.',
      hook: 'Don’t call us; we’ll call you.',
      tldr: 'Accept provider callbacks fast and safely: verify the signature, dedupe by event ID, process asynchronously, and reconcile for what never arrives.',
      details: [
        'Xu’s PSP flow: the payment service registers a webhook URL with the PSP during initial setup, and when payment events arrive through it, extracts the status and updates payment_order_status. The redirect URL is different: it sends the user’s browser to a result page and is lost if the browser closes. For long-running payments (3D Secure, manual review) the PSP returns pending and reports the outcome later by webhook, though some PSPs expect the merchant to poll instead.',
        'Authenticate every call (general practice, not in the books): the URL is public, so providers sign the raw body with a shared secret (HMAC-SHA256) and include a timestamp. Recompute the signature over the raw bytes, compare in constant time, and reject timestamps more than a few minutes old (Stripe’s libraries default to 5), which blocks replays of captured requests.',
        'Acknowledge fast, work later: providers treat slow or failed responses as failures and retry, so validate, persist or enqueue the event, and return 2xx within milliseconds, leaving the real work to a worker. A handler that calls three services before answering times out, is retried and runs the work twice.',
        'At least once, in any order: retries create duplicates, and a later event (refunded) can arrive before an earlier one (succeeded). Deduplicate by the provider’s event ID, apply an event only if it moves the state forward, or treat the webhook as a hint and fetch the current object from the provider’s API.',
        'Backstops (DDIA, Xu): DDIA notes that webhooks and other direct messaging assume both sides are online, and a producer that crashes loses the messages it meant to retry. Xu’s answer for payments is reconciliation: compare the ledger with the PSP’s nightly settlement file and route mismatches to automated fixes or the finance team, and poll for anything stuck in pending.',
      ],
      quiz: {
        q: 'A shop’s PSP webhook handler updates the order, emails the customer and calls the warehouse API before returning 200, which often takes 15 s. The PSP retries after 10 s. What goes wrong, and what fixes it?',
        choices: [
          'Nothing, since the PSP stops retrying once a 200 eventually arrives',
          'Double emails and shipments; ack fast, queue the work, dedupe by event ID',
          'Lost events; move the integration from webhooks to the redirect URL',
          'Signature failures; rotate the HMAC secret whenever a retry is received',
        ],
        answer: 1,
        why: 'Every delivery passes the 10 s limit, so the PSP retries while the first handler is still running, and each side effect runs again: two emails, two warehouse calls. Returning 200 right after verifying and enqueueing the event, then processing it idempotently by event ID, fixes both. A late 200 does not cancel retries already sent, the redirect URL is less reliable than the webhook, and the signature was never the problem.',
      },
      refs: [
        { src: 'xu2', ch: 11, sec: 'PSP integration' },
        { src: 'xu2', ch: 11, sec: 'Reconciliation' },
        { src: 'ddia', ch: 11, sec: 'Messaging Systems' },
        { src: 'xu2', ch: 11, sec: 'Handling payment processing delays' },
      ],
    },
  ],
};
