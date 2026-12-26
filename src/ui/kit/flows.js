/**
 * System diagrams that can run: pick a request and watch it travel from part to part. This file
 * holds what they say, diagram.js and board/system.js draw them. Pure: covered by tests/looks.test.js.
 * A design step without an entry here shows its text diagram instead.
 *
 * nodes: id → [column, row, icon, name]. edges: pairs of ids. A hop is [from, to, text, via],
 * where `via` lists the nodes a hop passes through when no edge joins its two ends.
 */
const DIAGRAMS = {
  'url-shortener/6': {
    columns: 4,
    rows: 4,
    nodes: {
      client: [0, 0, 'laptop', 'Client'],
      lb1: [1, 0, 'balancer', 'Load balancer'],
      write: [2, 0, 'gear', 'Write API'],
      ids: [3, 0, 'calc', 'ID allocator'],
      store: [2, 1, 'db', 'URL store'],
      rep: [3, 1, 'replicas', 'Read replicas'],
      browser: [0, 2, 'laptop', 'Browser'],
      lb2: [1, 2, 'balancer', 'Load balancer'],
      redirect: [2, 2, 'gear', 'Redirect service'],
      cache: [3, 2, 'bolt', 'Cache'],
      queue: [2, 3, 'queue', 'Queue'],
      stats: [3, 3, 'bars', 'Analytics'],
    },
    edges: [
      ['client', 'lb1'],
      ['lb1', 'write'],
      ['write', 'ids'],
      ['write', 'store'],
      ['store', 'rep'],
      ['browser', 'lb2'],
      ['lb2', 'redirect'],
      ['redirect', 'cache'],
      ['redirect', 'store'],
      ['redirect', 'queue'],
      ['queue', 'stats'],
    ],
    flows: [
      {
        name: 'Create a link',
        hops: [
          ['client', 'lb1', 'The client sends POST /urls with the long URL.'],
          ['lb1', 'write', 'The load balancer hands it to any write server. They are stateless.'],
          ['write', 'ids', 'The server takes an ID from its leased range.'],
          ['ids', 'write', 'It turns the ID into a short Base62 code.'],
          ['write', 'store', 'It inserts the mapping. The code column is unique.'],
          ['store', 'write', 'The row is saved.'],
          ['write', 'client', 'The short URL goes back to the client.', ['lb1']],
        ],
      },
      {
        name: 'Open a link',
        hops: [
          ['browser', 'lb2', 'The browser asks for GET /{code}.'],
          ['lb2', 'redirect', 'The load balancer picks a redirect server.'],
          ['redirect', 'cache', 'The server looks in the cache first. Hit.'],
          ['cache', 'redirect', 'The long URL comes straight back.'],
          ['redirect', 'browser', 'The browser is redirected. The database was never touched.', ['lb2']],
        ],
      },
      {
        name: 'Cache miss',
        hops: [
          ['browser', 'lb2', 'The browser asks for GET /{code}.'],
          ['lb2', 'redirect', 'The load balancer picks a redirect server.'],
          ['redirect', 'cache', 'The code is not in the cache. Miss.'],
          ['cache', 'redirect', 'So the server has to ask the database.'],
          ['redirect', 'store', 'It reads the mapping from the URL store.'],
          ['store', 'redirect', 'The long URL comes back.'],
          ['redirect', 'browser', 'The browser is redirected, a little slower this time.', ['lb2']],
        ],
      },
      {
        name: 'Click event',
        hops: [
          ['redirect', 'queue', 'After the redirect, the click goes on a queue.'],
          ['queue', 'stats', 'Analytics reads it later, so counting never slows a redirect.'],
        ],
      },
    ],
  },
};

export const diagramFor = (designId, step) => DIAGRAMS[`${designId}/${step}`] ?? null;
export const allDiagrams = () => Object.entries(DIAGRAMS);
