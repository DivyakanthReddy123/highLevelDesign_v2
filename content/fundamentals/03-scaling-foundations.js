/** Module 03 — Scaling Foundations. Migrated from v1; pending v2 rewrite. */
export default {
  id: 'scaling-foundations',
  title: 'Scaling Foundations',
  summary: 'From one server to many: stateless tiers, load balancing, DNS and service boundaries.',
  cards: [
    {
      id: 'load-balancer',
      title: 'Load Balancer',
      difficulty: 'easy',
      meaning: 'Distributes incoming traffic across multiple healthy servers.',
      why: 'Improves availability and lets stateless services scale horizontally.',
      when: 'When one server cannot handle traffic or failover is needed.',
      example: 'Client → Load Balancer → App Server 1/2/3.',
      types: ['Layer 4', 'Layer 7', 'Round-robin', 'Least connections', 'Consistent-hash based routing'],
      tradeoffs: 'Adds another network hop and must itself be highly available.',
      phrase: 'I would keep app servers stateless behind a load balancer.',
      hook: 'Spread traffic, avoid one server dying.',
      tldr: 'Traffic cop for servers.',
      details: [
        'A load balancer lets you horizontally scale stateless services. Instead of one app server doing all work, many app servers share the load.',
        'It also improves availability because unhealthy servers can be removed from rotation. This is why health checks matter.',
        'For interviews, pair load balancing with stateless app servers. If sessions are stored locally on one server, load balancing becomes harder unless you use sticky sessions or external session storage.',
      ],
      quiz: {
        q: 'What is the main benefit of a load balancer?',
        choices: ['Stores images', 'Splits traffic across servers', 'Encrypts database rows', 'Creates indexes'],
        answer: 1,
        why: 'It routes traffic to healthy backend servers.',
      },
      refs: [{ text: 'Alex Xu Vol.1: Scale from zero to millions' }, { text: 'Acing SDI Ch.3: Scalability' }],
    },
    {
      id: 'api-gateway-edge-proxy',
      title: 'API Gateway / Edge Proxy',
      difficulty: 'medium',
      meaning:
        'An API gateway is the front door for client requests. It centralizes routing, authentication hooks, rate limits, request validation, and cross-cutting edge behavior before traffic reaches internal services.',
      why: 'Without an edge layer, every service must repeatedly implement auth, throttling, logging, versioning, and routing. That creates inconsistent behavior and weak protection during traffic spikes.',
      when: 'Use it when many client-facing services need common policies, when mobile/web clients need stable APIs, or when you want to protect internal services from direct public access.',
      example:
        'A mobile app calls api.company.com. The gateway validates JWT, applies per-user rate limits, routes /feed to Feed Service and /media to Media Service, and emits request metrics.',
      types: ['API gateway', 'Reverse proxy', 'BFF', 'Ingress controller', 'Service mesh edge'],
      tradeoffs:
        'Centralization simplifies policy enforcement but can become a bottleneck or a large shared dependency. Keep business logic out of the gateway.',
      phrase:
        'I would put an API gateway at the edge for auth, rate limiting, request validation, routing, and centralized observability, while keeping domain logic inside services.',
      hook: 'Gateway = bouncer + receptionist.',
      tldr: 'One front door protects many services.',
      details: [],
      quiz: {
        q: 'What should usually not live inside an API gateway?',
        choices: ['Rate limiting', 'Request routing', 'Business domain logic', 'Authentication checks'],
        answer: 2,
        why: 'The gateway should handle cross-cutting edge concerns. Business logic belongs inside domain services.',
      },
      refs: [{ text: 'Acing SDI Ch.6: Common API paradigms' }, { text: 'Acing SDI Ch.13: OAuth/OpenID appendix' }],
    },
  ],
};
