/** Module 13 — Security & Abuse Prevention. Identity vs permission, OAuth and OIDC tokens, rate limiting, signed URLs, encryption, secrets and privacy. */
export default {
  id: 'security',
  title: 'Security & Abuse Prevention',
  summary: 'Separate identity from permission, issue and verify tokens safely, rate-limit abuse, and protect data in transit and at rest.',
  cards: [
    {
      id: 'authn-authz',
      title: 'Authentication vs authorization',
      difficulty: 'easy',
      meaning:
        'Authentication verifies who is calling (a user, a device or a service) by checking a credential such as a password, a session cookie, a signed token or a client certificate. Authorization decides whether that identity may perform this action on this specific resource, and it runs on every request, not once at login.',
      why: 'Most access-control breaches involve no broken login: an authenticated user changes /invoices/1001 to /invoices/1002 and reads another customer’s invoice, because the service checked that someone was logged in, not who owns the invoice. Keeping the two questions separate, and asking the second one per resource, closes that hole.',
      when: 'Every design with accounts, private or multi-tenant data, sharing, admin actions or money. Say where identity is verified (gateway, identity service), where per-resource checks run (the service that owns the data), and how services authenticate to each other.',
      example:
        'Xu’s S3-like object store: for PUT /bucket-to-share/script.txt, the stateless API service first asks the identity and access management (IAM) service whether the caller is who the request claims and holds WRITE permission on bucket-to-share. Only then does it send the bytes to the data store and record the object’s metadata. A caller whose identity is valid but who holds only READ permission gets 403, and nothing is written.',
      types: [
        'Credentials: session cookie, bearer token, API key, client certificate',
        'Role-based access control (RBAC)',
        'Attribute-based access control (ABAC)',
        'Relationship-based access control (Zanzibar-style tuples)',
        'Per-object ACLs (owner, editor, viewer)',
        'Service identities (mTLS, OAuth client credentials)',
      ],
      tradeoffs:
        'A central authorization service or policy engine gives one model and one audit trail but adds a network hop and a dependency to every request; checks embedded in each service are fast but drift apart and are hard to audit. Fine-grained models (ABAC, relationship-based) express sharing and org hierarchies at the cost of harder reasoning and caching, while coarse RBAC stays simple until per-resource sharing causes role explosion. Caching permission decisions saves latency but delays revocation.',
      phrase:
        'I’d authenticate once at the gateway, then have each service check permission on the specific resource for every request, deny by default, so editing an ID in a URL exposes nothing.',
      hook: 'Identity once, permission every request.',
      tldr: 'Authenticate to learn who is calling; authorize every request against the specific resource, deny by default, with the least privilege that works.',
      details: [
        'Acing’s definitions: authorization gives a user (a person or a system) permission to access a specific resource or function; authentication verifies the user’s identity. Its warning about “login with OAuth 2.0” follows from this: OAuth delegates authorization and says nothing reliable about who logged in, which is why OpenID Connect exists (next card).',
        'Object-level checks: “is logged in” is not an authorization check. Every handler that takes an ID must verify the caller’s relation to that object (owner, member of the owning organization, shared with), preferably by scoping the query itself (WHERE id = ? AND account_id = ?) so a forgotten check returns nothing. The flaw is called an insecure direct object reference, and OWASP ranks broken access control first in its 2021 Top 10 (industry sources). Random UUIDs slow enumeration but are not access control: a leaked link still works.',
        'Models: RBAC maps users to roles and roles to permissions (Acing’s notification templates use admin, write, read and none; its recipient groups have read and write roles) and is easy to audit. ABAC evaluates rules over attributes of the user, the resource and the context (department, data classification, region, time). Relationship-based access, popularized by Google’s Zanzibar paper (industry, not in the books), stores tuples such as doc:9001#viewer@user:42 and answers “can user 42 view doc 9001?” by also following group membership and folder inheritance, which suits Drive-style sharing.',
        'Least privilege (Acing 3.10.1): do not assume internal services or employees are trustworthy; grant access limited in scope and duration, use RBAC for repositories and CI/CD, and log every access to sensitive databases, internal callers included. Services authenticate to each other too, with mTLS certificates or OAuth client credentials, and each holds only the permissions its job needs.',
        'Where checks live: the gateway authenticates and enforces coarse rules (Acing lists authentication and authorization among an API gateway’s security functions), but fine-grained checks belong in the service that owns the resource, since only it knows the owner and the ACL. Authorization fails closed: a timed-out permission lookup is a denial, never an allow. Returning 404 instead of 403 for objects the caller may not see hides whether they exist (common API practice).',
      ],
      quiz: {
        q: 'A logged-in user changes the URL from /api/invoices/1001 to /api/invoices/1002 and downloads another customer’s invoice. The gateway validates every session token. Which change fixes the vulnerability?',
        choices: [
          'Replace sequential invoice IDs with random UUIDs that cannot be guessed',
          'Shorten session lifetimes so stolen tokens expire within a few minutes',
          'Check in the invoice service that the caller may view invoice 1002',
          'Require a second authentication factor before downloading any invoice',
        ],
        answer: 2,
        why: 'The caller was correctly authenticated; what failed was authorization on the specific object, an insecure direct object reference. The invoice service must check the caller’s relation to each invoice, for example by scoping the query to the caller’s account. Random IDs make guessing harder, but any leaked or shared link still works, and shorter sessions or a second factor only strengthen authentication, which was never broken.',
      },
      refs: [
        { src: 'acing', ch: 'B' },
        { src: 'xu2', ch: 9, sec: 'High-level design' },
        { src: 'acing', ch: 3, sec: '3.10' },
        { src: 'acing', ch: 6, sec: '6.1' },
      ],
    },
    {
      id: 'oauth-oidc-tokens',
      title: 'OAuth 2.0, OpenID Connect and tokens',
      difficulty: 'hard',
      meaning:
        'OAuth 2.0 is a protocol for delegated authorization: a user lets a client app access a limited set of their resources (scopes) on another service without sharing their password, and the app receives an access token for those scopes. OpenID Connect (OIDC) is a thin layer on top that adds authentication: an ID token that says who logged in, a user-info endpoint and standard scopes.',
      why: 'Simple login hands the password to every app and grants all or nothing: before OAuth, Yelp asked users for their Gmail password just to email their contacts, and a budgeting app needed full online-banking credentials to read a balance (Acing’s examples). Tokens give partial, expiring access, and passwords, resets and 2FA stay with one identity provider instead of every application.',
      when: '“Sign in with Google” or company single sign-on (OIDC); third-party apps acting on a user’s data (OAuth scopes); mobile and single-page apps calling your API; service-to-service calls (client credentials). In an interview, name the flow, where tokens are validated, how long they live and how they are revoked.',
      example:
        'Acing’s Yelp–Google flow: Yelp redirects the browser to accounts.google.com with client_id, redirect_uri, the scopes openid and contacts, response_type=code and a random state. The user logs in at Google and consents, and Google redirects to yelp.com/callback?code=…&state=…. Yelp checks that state matches, and its backend POSTs the code with its client secret to Google’s token endpoint, receiving an access token (plus an ID token, because openid was requested). Calls to the Contacts API carry Authorization: Bearer <token>; deleting contacts, outside the granted scope, is refused.',
      types: [
        'Authorization code flow (front and back channel)',
        'Authorization code with PKCE (mobile and single-page apps)',
        'Client credentials (machine to machine)',
        'Implicit and password flows (legacy)',
        'Access, refresh and ID tokens',
        'Self-contained JWT vs opaque reference token',
      ],
      tradeoffs:
        'Delegating login to an identity provider removes password storage and resets from your code but makes the provider a dependency of every sign-in and adds redirects. Self-contained signed tokens (JWTs) are checked locally with a public key, with no session store and no network hop, but cannot be recalled: a leaked token works until it expires. Opaque tokens and server sessions are revocable at once but cost a lookup on every request. Shorter token lifetimes shrink the leak window and add refresh traffic.',
      phrase:
        'I’d use OIDC’s authorization code flow for sign-in, short-lived JWT access tokens that the gateway verifies locally, and server-side refresh tokens we can revoke, with scopes limiting each client.',
      hook: 'OAuth grants access; OIDC proves identity.',
      tldr: 'OAuth 2.0 delegates scoped access through tokens, OIDC adds an ID token for login, and access tokens stay short-lived because signed tokens cannot be recalled.',
      details: [
        'Roles (Acing B.5): the resource owner (the user), the client (the app), the authorization server (accounts.google.com) and the resource server (the Contacts API), which may be one system or two. The client registers once and receives a client ID, sent openly on the front channel, and a client secret, used only in the token exchange. Scopes name permissions (read contacts, read email, delete email); the consent screen lists them, and the access token works only for those granted.',
        'Why a code first and a token second (Acing B.5.3): the browser is a front channel, where page source, extensions and logged requests can expose anything that passes through it. Only the short-lived authorization code travels through the browser, and it is useless without the client secret, which goes only over the back channel, a TLS call from the client’s server to the authorization server. The state parameter ties the callback to the original request to block CSRF, and a nonce guards against replay.',
        'Other flows (Acing B.6): implicit returns the token directly in the redirect (front channel only, so the token is exposed to the browser), resource owner password credentials is legacy and not recommended, and client credentials serves machine-to-machine calls. Acing maps native apps to the code flow with PKCE and single-page apps to implicit; current guidance (the OAuth 2.0 Security Best Current Practice, not in the books) retires implicit and uses the code flow with PKCE for single-page apps as well.',
        'OpenID Connect (Acing B.7): an OAuth access token shows only that its holder may use certain scopes, not who the user is, so early social-login buttons each added their own non-interoperable hack. OIDC standardizes an ID token with a header, claims about the user and a signature the client verifies without calling the authorization server, plus a user-info endpoint and standard scopes. Single sign-on reuses one identity-provider session across many apps; enterprises often implement it with SAML (Acing B.3).',
        'JWT vs opaque tokens (general practice; Acing only notes that a refresh token gets a new access token without involving the user): a JWT carries signed claims (sub, scope, exp), so any service verifies it with the issuer’s public key and keeps no per-session memory, the advantage Acing credits to token protocols over cookie sessions. The price is revocation: a logout or password change cannot reach tokens already issued. Typical answers are access tokens that live minutes, refresh tokens stored server-side and rotated on each use so they can be revoked, and a denylist of token IDs checked only on sensitive operations. Keep tokens out of URLs and logs.',
      ],
      quiz: {
        q: 'Your gateway verifies 1-hour JWT access tokens locally with the identity provider’s public key. A user reports a stolen laptop, and you revoke their session at the identity provider. What happens to the access token on the stolen laptop?',
        choices: [
          'It stops working at once, because the gateway sees the revoked session',
          'It works until it expires; short lifetimes and revocable refresh tokens limit it',
          'It stops working once the gateway restarts and reloads the public key',
          'It works indefinitely unless the provider rotates its signing key',
        ],
        answer: 1,
        why: 'A self-contained token is checked only against its signature and its exp claim, so the gateway never learns about the revoked session and the token works until it expires. Short access-token lifetimes bound that window, and revoking the server-side refresh token stops new access tokens from being issued. Restarting the gateway changes nothing, and the token does expire on its own; rotating the signing key would kill it, but would also log out every other user.',
      },
      refs: [
        { src: 'acing', ch: 'B' },
        { src: 'acing', ch: 13, sec: '13.3' },
      ],
    },
    {
      id: 'rate-limiting',
      title: 'Rate limiting algorithms',
      difficulty: 'medium',
      meaning:
        'A rate limiter caps how many requests a client (a user, API key, IP address or device) can make in a time window and rejects, delays or queues the excess. The algorithm defines how the rate is measured: tokens refilled at a fixed rate, a queue drained at a fixed pace, or request counts in fixed or sliding windows.',
      why: 'Without limits, one buggy client, scraper or attacker can exhaust shared capacity, brute-force passwords or API keys, and run up per-call fees for paid third-party APIs such as credit checks or payments. Autoscaling takes minutes to add hosts and still serves the abusive traffic; a limiter rejects it from the first excess request.',
      when: 'Any external-facing API (Acing says to mention it in almost every such design); login, signup, password-reset and one-time-code endpoints; expensive operations such as search, exports or ML inference; and outgoing calls to metered APIs. Not for paid subscription quotas, which need exact, durable accounting (Acing 8.2).',
      example:
        'A public API allows 100 requests/s per API key with bursts up to 200: a token bucket of capacity 200 refilled at 100 tokens/s. A client with a full bucket can send 200 requests at once and then settles at 100/s; the 201st request of the burst gets 429 Too Many Requests with X-Ratelimit-Remaining: 0. Login is stricter: 5 attempts per minute per client, the Lyft rule Xu quotes.',
      types: [
        'Token bucket: bursts up to capacity, average = refill rate',
        'Leaky bucket: FIFO queue drained at a fixed rate',
        'Fixed window counter',
        'Sliding window log',
        'Sliding window counter',
        'Hard vs soft limits',
      ],
      tradeoffs:
        'Token and leaky buckets have two parameters that are hard to tune; fixed windows are cheapest but admit up to 2× the limit around a boundary; a sliding log is exact but stores a timestamp per request, rejected ones included; a sliding counter is cheap but approximate, since it assumes the previous window’s requests were evenly spread. Distributed enforcement trades accuracy for latency: a shared counter store costs a network hop per request, while local counts synchronized periodically let a client briefly exceed the limit across hosts.',
      phrase:
        'I’d use a token bucket per API key and endpoint, sized for the burst we accept and refilled at the sustained rate, and answer excess requests with 429 plus Retry-After and remaining-quota headers.',
      hook: 'Tokens for bursts, windows for counts.',
      tldr: 'Choose by how each algorithm treats bursts and window boundaries: token bucket for bursty APIs, sliding window counter for cheap smooth limits, logs only for small limits.',
      details: [
        'Token bucket (Xu, Acing): capacity B, refill rate R, one token per request, and an empty bucket rejects. Store only (tokens, last_refill) and refill lazily on each request, tokens = min(B, tokens + elapsed × R), instead of a job that tops up every key each second, which Acing shows is impractical for 10 M Redis keys. Bursts up to B pass while the long-run average stays R; Amazon and Stripe use it. Keep one bucket per rule: 1 post/s, 150 friend requests/day and 5 likes/s are three buckets per user, plus a global bucket for an absolute ceiling such as 10,000 requests/s.',
        'Leaky bucket: requests join a fixed-size FIFO queue drained at a constant rate, so output is perfectly steady, which suits a downstream that needs an even pace (Shopify uses it, per Xu). The cost: a burst fills the queue with old requests and newer ones are dropped, and a queue per key takes more memory than a token count (Acing).',
        'Fixed window boundary: with a limit of 5/min reset on the minute, 5 requests at 2:00:59 and 5 at 2:01:00 all pass, 10 requests in two seconds, twice the limit within one rolling minute (Xu; Acing shows the same at 8:01). A sliding window log fixes it by storing each timestamp, typically in a Redis sorted set: drop entries older than the window, add the new one, allow if the count is within the limit. It is exact, but memory grows with the limit and rejected requests stay in the log, which at least lets you measure a client’s real request rate (Acing).',
        'Sliding window counter (Xu’s formula): estimate = requests in the current window + requests in the previous window × the share of the rolling window that overlaps the previous one. With a limit of 7/min, 5 requests last minute and 3 so far, a request 30% into the current minute counts 3 + 5 × 0.7 = 6.5, rounded down to 6, so it passes. It assumes the previous window was evenly spread, yet Cloudflare measured only 0.003% of 400 M requests wrongly allowed or limited. Acing’s variant sums 60 sub-windows of 1/60 the window length, slightly undercounting.',
        'Where and how: enforce server-side, since clients can be forged, usually in API gateway middleware next to authentication (Xu). Layer the keys: per IP against anonymous floods, per user or API key, per endpoint for expensive calls; volumetric floods are filtered lower down (Xu mentions iptables at layer 3). Answer 429 with X-Ratelimit-Limit, X-Ratelimit-Remaining and X-Ratelimit-Retry-After, or queue the work, such as orders during overload. Hard limits never exceed the threshold; soft limits allow brief overshoot. The rate-limiter design covers Redis counters, atomic checks and multi-region sync.',
      ],
      quiz: {
        q: 'An API allows 100 requests per minute per key using a fixed window counter. Monitoring shows clients sending 200 requests within a few seconds around each minute boundary, all of them accepted. Which change stops this while keeping memory per key small?',
        choices: [
          'Halve the limit to 50 per minute so a boundary burst stays under 100',
          'Keep a sorted log of every request timestamp for each API key',
          'Move the counters from Redis into SQL for stronger consistency',
          'Use a sliding window counter that weights the previous window’s count',
        ],
        answer: 3,
        why: 'The fixed window resets on the minute, so 100 requests just before and 100 just after a boundary all pass. A sliding window counter estimates the rolling minute from two counters (current plus previous × overlap), so most of the burst after the boundary is rejected, at the cost of approximate counts. A timestamp log is exact but stores up to 100 entries per key, halving the limit punishes well-behaved clients and still lets 100 through at the boundary, and moving the counters changes storage, not the algorithm.',
      },
      refs: [
        { src: 'xu1', ch: 4, sec: 'Algorithms for rate limiting' },
        { src: 'acing', ch: 8, sec: '8.9' },
        { src: 'xu1', ch: 4, sec: 'Rate limiter headers' },
        { src: 'acing', ch: 3, sec: '3.9' },
      ],
    },
    {
      id: 'signed-urls',
      title: 'Signed URLs and direct-to-storage access',
      difficulty: 'medium',
      meaning:
        'A signed (pre-signed) URL is a link to one object in object storage or on a CDN that carries its own authorization: the object path, the allowed operation (GET or PUT), an expiry time and a signature made with a secret key the storage service can verify. Whoever holds it can perform that one operation until it expires, without credentials and without the bytes passing through your application servers.',
      why: 'Routing every upload and download through application servers spends their bandwidth, memory and connections on byte copying; a 1 GB upload over a mobile link holds a connection for minutes. Making the bucket public instead gives up access control. Signing keeps the permission decision in the application while object storage or the CDN carries the bytes.',
      when: 'User uploads of photos, videos, documents and attachments; downloads of private media such as purchased content, invoices, resumes and private photos; CDN delivery of paid or copyrighted assets, where tokens also stop hotlinking (Acing 13.3); temporary sharing links.',
      example:
        'A YouTube-style upload with Xu’s pre-signed upload URL: the client asks the API servers for a URL; the API checks that the user may upload, records the video with status UPLOADING and returns an S3 PUT URL for the key originals/{video_id}, valid for 15 minutes. The client sends the 300 MB file straight to S3, which verifies the signature and expiry, and the object-created event starts transcoding. Private downloads work the same way: each page view gets GET URLs valid for a few minutes.',
      types: [
        'Pre-signed upload URL (PUT, or POST with a policy)',
        'Pre-signed download URL (GET)',
        'Multipart upload with a signed URL per part',
        'CDN signed URL or signed cookie',
        'Azure Shared Access Signature (SAS)',
      ],
      tradeoffs:
        'A signed URL is a bearer credential: anyone who obtains it (from logs, browser history, a Referer header, a forwarded message) can use it until it expires, and it usually cannot be revoked on its own, only by waiting, deleting the object or rotating the signing key, which invalidates every outstanding URL. Short expiries limit leaks but break slow downloads, paused videos and cached pages. With direct uploads the server never sees the bytes, so validation and malware scanning move after the upload, and abandoned uploads need cleanup.',
      phrase:
        'I’d check permission in our API, then return a pre-signed URL for that one object, valid for minutes, so the bytes go straight between the client and object storage or the CDN.',
      hook: 'Permission from the app, bytes from storage.',
      tldr: 'The API decides who may touch an object and signs a short-lived URL; storage or the CDN verifies the signature and moves the bytes directly.',
      details: [
        'How it works (general cloud practice): the server computes a signature over the method, bucket and key, the expiry and sometimes headers such as the content type, using a key the storage service can check; storage recomputes it on every request and rejects any change to the path, method or expiry. S3 calls these pre-signed URLs and Azure calls them Shared Access Signatures (Xu). For uploads, sign every constraint the provider supports (the exact key, the content type, a size range through S3 POST policies) so a client cannot upload 50 GB or overwrite someone else’s object.',
        'CDN tokens (Acing 13.3): the CDN gives each customer a secret key and an SDK; the customer’s app builds a token from the key, the CDN URL, an expiry and optional allowed IP ranges and countries, and appends it to the URL, which Acing calls URL signing. The CDN verifies the token, the IP and the region before serving. On an expired token the CDN can answer 302 to send the user back to the customer, which issues a fresh token and redirects again. Referrer checks alone are not security, because the Referer header is trivially spoofed.',
        'Expiry vs leak risk: a URL valid for 7 days that leaks into a forum serves the file to anyone for 7 days; one minted per view with a 5-minute expiry leaks for minutes. URLs already issued survive logout and permission changes, so Acing’s CDN deletes the user’s token on logout, either synchronously, accepting a slower logout, or asynchronously through a Kafka topic. To cut access at once, delete or move the object, or rotate the key. For long videos, a signed cookie over a path prefix or a token the player refreshes avoids expiring mid-stream (industry practice).',
        'Key rotation (Acing 13.3.2): rotate signing keys on a schedule with an overlap window in which both the old and the new key validate, so every system can switch gradually; when a key is known to be stolen, rotate at once and give the old key a very short expiry. Signing keys live in a secrets manager, never in client code.',
        'Direct uploads move work after the upload: keep the object private until an object-created event has triggered type checks, size checks and malware or content scanning, and track each upload’s state in the database so abandoned ones can be cleaned up. Large files go up in parts, one signed URL per part, so a failed part is retried alone; Acing’s CDN uses fixed 128 MB chunks, tracks finished chunks in its metadata service and runs a periodic job that deletes chunks of uploads never completed.',
      ],
      quiz: {
        q: 'A photo app embeds private photos using pre-signed GET URLs valid for 7 days. When an owner removes a friend from a private album, the friend can still open the album’s photos from URLs they saved. Which change fixes this with the least collateral damage?',
        choices: [
          'Sign a URL per page view, valid for a few minutes, after checking access',
          'Rotate the signing key whenever an owner changes an album’s members',
          'Check the Referer header so only our own pages can load the photos',
          'Purge the album’s photos from the CDN when its member list changes',
        ],
        answer: 0,
        why: 'A signed URL carries its own authorization, so a permission change cannot reach URLs already issued; they work until they expire. Minting short-lived URLs per view, after a permission check, shrinks that window to minutes. Rotating the signing key does revoke them, but for every user and object at once; the Referer header is trivially forged; and a CDN purge only empties caches, while the URL still authorizes a fresh fetch from the origin.',
      },
      refs: [
        { src: 'xu1', ch: 14, sec: 'Safety optimization: pre-signed upload URL' },
        { src: 'acing', ch: 13, sec: '13.3' },
        { src: 'acing', ch: 13, sec: '13.6' },
      ],
    },
    {
      id: 'encryption-privacy',
      title: 'Encryption, secrets and privacy',
      difficulty: 'medium',
      meaning:
        'Three layers of data protection. Encryption in transit protects data on the network (TLS from clients, mutual TLS between services); encryption at rest stores data encrypted, with keys managed apart from the data; privacy controls limit which personal data (PII) is collected, who and which services can read it, how long it is kept and how it is deleted. Secrets such as keys, passwords and tokens live in a secrets manager and are rotated.',
      why: 'Data leaks through stolen disks and backups, sniffed internal traffic, credentials committed to repositories or written to logs, and insiders querying data they do not need. Regulations such as GDPR and CCPA require safeguarding PII (Acing 3.10), and a deletion request that misses a cache, a search index or a backup is still unmet. DDIA quotes critics who call personal data a toxic asset or hazardous material: every copy is a liability.',
      when: 'Any design that stores PII (names, government IDs, addresses, emails, bank account identifiers, in Acing’s list), card data (PCI DSS), health data (HIPAA) or credentials; whenever user data is copied into derived stores such as analytics, search, caches, logs or ML features; and whenever the interviewer asks about security or privacy requirements.',
      example:
        'A ride-hailing app keeps names, phone numbers and addresses only in a user service behind strict access control; the trip, payment and analytics services store user IDs. TLS terminates at the edge, services call each other over mTLS with mesh-issued certificates, and the user database is encrypted at rest with a key held in a KMS. On a deletion request the user service deletes the profile and publishes UserDeleted, consumers purge caches and search documents, logs expire after 30 days, and event archives encrypted per user become unreadable once that user’s key is destroyed.',
      types: [
        'TLS at the edge, mTLS between services',
        'Encryption at rest with envelope encryption (KMS)',
        'Secrets manager with rotation',
        'PII isolation: one user service, IDs elsewhere',
        'Hashing and tokenization of identifiers',
        'Per-user keys for deletion (crypto-shredding)',
      ],
      tradeoffs:
        'Encryption costs CPU and latency, and mTLS adds certificate issuance, rotation and harder debugging; an expired certificate can take a service down. Encryption at rest protects against stolen disks and backups, not against a compromised application that holds the keys. Isolating PII behind one service adds a network hop and a dependency to every flow that needs a name or an email, and deletions spread across caches, indexes, logs and backups need tracking and tooling. Per-user keys add a key lookup to every read.',
      phrase:
        'I’d use TLS everywhere, including mTLS between services, encrypt at rest with keys in a KMS, keep PII in one user service while others store only user IDs, and propagate deletions to every copy.',
      hook: 'Lock the pipes, lock the disks, keep less.',
      tldr: 'TLS and mTLS in transit, encryption at rest with managed keys, secrets in a manager, PII isolated and minimized, and deletions that reach every copy.',
      details: [
        'In transit (Acing 3.9): TLS from clients is mandatory. Acing notes TLS is often terminated at the edge to save processing, with encryption between internal hosts kept for sensitive data; zero-trust practice (industry) encrypts and authenticates every internal call with mutual TLS, so both sides prove their identity with certificates. A service mesh automates it: the control plane obtains certificates from a certificate authority and pushes them to the sidecar proxies (Acing 6.2). DDIA’s end-to-end caution: TLS protects data on the wire, not against a compromised server.',
        'At rest: encryption is not hashing (Acing 3.9); ciphertext can be decrypted with the key, while a hash cannot be reversed. Envelope encryption (cloud KMS practice, not in the books) encrypts each object or table with its own data key and stores that key wrapped by a master key that never leaves the KMS; rotating the master key re-wraps small data keys instead of re-encrypting terabytes, and every unwrap is an audited call. Acing’s CDN keeps per-asset encryption keys in a secrets management service that gateway hosts authenticate to at startup.',
        'Secrets: never in source code, container images, config files in Git, URLs or logs; Acing’s logging guidance explicitly excludes passwords and connection strings. Services fetch secrets at runtime from a secrets manager (Acing’s batch auditing service gets its database credentials that way), access is granted per service and audited, and rotation uses an overlap window in which old and new credentials both work, as in Acing’s CDN key rotation, so a leaked secret has a bounded life.',
        'Minimize and isolate PII (Acing 3.10): keep user data behind one well-documented service with strict access control, and let other services store only user IDs, which can be changed periodically or after a breach. Apply access control to PII in databases and files, log access to sensitive databases even from internal services, and hash identifiers with SHA-2 or SHA-3 when computing aggregate statistics. Xu’s payment design stores card tokens instead of card numbers. DDIA argues for collecting data only for explicit purposes and purging it once it is no longer needed.',
        'Deletion must reach every copy: the primary store, caches, search indexes, analytics tables, ML features, logs and backups. DDIA warns that truly deleting data is hard, because storage engines, SSDs and deliberately immutable backups keep old copies, and immutable logs need history rewriting (Datomic’s excision). Acing’s answer for append-only stores such as HDFS is a key per customer kept in a mutable database: deleting the key makes all of that customer’s data unreadable, a technique known in industry as crypto-shredding. Bound everything else with retention periods.',
      ],
      quiz: {
        q: 'An analytics pipeline appends every user event, including email addresses, to immutable Parquet files in a data lake, and its backups are immutable too. Deletion requests must be honored within 30 days. Which design makes deletion practical?',
        choices: [
          'Rewrite every Parquet file holding the user’s events for each request',
          'Mark the user deleted and filter their events out of every report',
          'Store user IDs, not emails, and encrypt each user’s events with their own key',
          'Encrypt the whole lake with one KMS key and restrict who can read it',
        ],
        answer: 2,
        why: 'With only user IDs in the events and each user’s data encrypted under its own key, deleting that key makes every copy unreadable, including files that are never rewritten and immutable backups, which is how Acing handles PII in append-only stores. Rewriting files per request rescans the lake for every deletion and still misses the backups, a deleted flag hides data without removing it, and a single shared key protects against stolen disks but cannot be destroyed for one user.',
      },
      refs: [
        { src: 'acing', ch: 3, sec: '3.10' },
        { src: 'acing', ch: 3, sec: '3.9' },
        { src: 'ddia', ch: 12, sec: 'Privacy and Tracking' },
        { src: 'ddia', ch: 11, sec: 'State, Streams, and Immutability' },
      ],
    },
  ],
};
