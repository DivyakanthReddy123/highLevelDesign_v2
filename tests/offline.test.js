/** The page's own files, and the service worker that keeps them for use without a network. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { APP } from '../src/config.js';
import { HEROES, heroPicture } from '../src/ui/kit/icons.js';

const SITE = 'https://example.test/app/';
const file = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => fs.readFileSync(file(path), 'utf8');

/** The Cache API with the parts the worker uses, on top of plain maps. */
function fakeCaches(network) {
  const stores = new Map();
  const address = (request) => new URL(request.url ?? request, SITE).href;
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const kept = stores.get(name);
    const cache = {
      match: async (request, { ignoreSearch } = {}) => {
        const url = address(request);
        return kept.get(ignoreSearch ? url.split('?')[0] : url)?.clone();
      },
      put: async (request, response) => void kept.set(address(request), response),
      add: async (request) => {
        const response = await network(request);
        if (!response.ok) throw new TypeError('not found');
        kept.set(address(request), response);
      },
      addAll: (requests) => Promise.all(requests.map(cache.add)),
    };
    return cache;
  };
  return { stores, api: { open, keys: async () => [...stores.keys()], delete: async (name) => stores.delete(name) } };
}

/** Starts the worker. `site` maps addresses to texts; `online` can be switched off. */
function startWorker(site) {
  const handlers = {};
  const state = { online: true, claimed: false };
  const network = async (request) => {
    if (!state.online) throw new TypeError('offline');
    const url = new URL(request.url ?? request, SITE).href;
    return url in site ? new Response(site[url]) : new Response('', { status: 404 });
  };
  const { stores, api } = fakeCaches(network);
  // Node's own Request wants full addresses and knows no "navigate", so a plain object stands in for it.
  const Request = function (url, options) {
    return { url: new URL(url, SITE).href, method: 'GET', mode: 'no-cors', ...options };
  };
  const context = vm.createContext({
    ...{ URL, Response, Request, Promise, fetch: network, caches: api },
    self: {
      location: new URL(SITE),
      addEventListener: (type, handler) => (handlers[type] = handler),
      skipWaiting() {},
      clients: { claim: async () => void (state.claimed = true) },
    },
  });
  vm.runInContext(read('service-worker.js'), context);
  const fire = async (type, fields = {}) => {
    const waiting = [];
    let answer;
    handlers[type]({ ...fields, waitUntil: (p) => waiting.push(p), respondWith: (p) => (answer = p) });
    const response = await answer;
    for (let i = 0; i < waiting.length; i += 1) await waiting[i];
    return response;
  };
  const get = async (path, options) => {
    const response = await fire('fetch', { request: new Request(path, options) });
    return response && (response.type === 'error' ? 'error' : response.text());
  };
  return { state, stores, fire, get, constant: (name) => vm.runInContext(name, context) };
}

/** Everything the worker wants to have, answered with its own address. */
function siteFor(worker) {
  return Object.fromEntries(worker.constant('SHELL').map((path) => [new URL(path, SITE).href, path]));
}

test('the version is the same everywhere', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.equal(APP.version, version);
  assert.equal(startWorker({}).constant('VERSION'), version);
});

test('every file the page and the manifest name exists', () => {
  const html = read('index.html');
  const named = [...html.matchAll(/(?:href|src)="(?!https?:|#)([^"]+)"/g)].map((m) => m[1]);
  const icons = JSON.parse(read('manifest.webmanifest')).icons.map((i) => i.src);
  assert.ok(named.length > 8);
  for (const path of [...named, ...icons]) assert.ok(fs.existsSync(file(path)), `${path} is missing`);
});

test('the worker precaches files that exist, and all that both designs need to look right', () => {
  const shell = startWorker({}).constant('SHELL');
  for (const path of shell) assert.ok(fs.existsSync(file(path)), `${path} is missing, so the worker would never install`);
  const styles = fs.readdirSync(file('assets/css')).map((name) => `assets/css/${name}`);
  const scripts = [...read('index.html').matchAll(/<script [^>]*src="(assets[^"]+)"/g)].map((m) => m[1]);
  const icons = fs.readdirSync(file('assets/icons')).map((name) => `assets/icons/${name}`);
  const pictures = ['assets/icons3d/small.webp', 'assets/icons3d/map.webp', ...HEROES.map(heroPicture)];
  for (const path of [...styles, ...scripts, ...icons, ...pictures])
    assert.ok([...shell].includes(`./${path}`), `${path} is not precached`);
});

test('after one visit the app opens without a network', async () => {
  const site = siteFor(startWorker({}));
  const module = `${SITE}src/main.js`;
  const font = 'https://fonts.gstatic.com/a.woff2';
  const tracker = 'https://elsewhere.test/x.js';
  Object.assign(site, { [module]: 'the app', [font]: 'a font', [tracker]: 'not ours' });
  const worker = startWorker(site);
  await worker.fire('install');
  await worker.fire('activate');
  assert.equal(worker.state.claimed, true);
  await worker.fire('message', { data: { keep: [module, font, tracker, `${SITE}gone.js`] } });
  worker.state.online = false;
  assert.equal(await worker.get('./', { mode: 'navigate' }), './');
  assert.equal(await worker.get('./?from=home', { mode: 'navigate' }), './');
  assert.equal(await worker.get('./old/address', { mode: 'navigate' }), './index.html');
  assert.equal(await worker.get('./src/main.js'), 'the app');
  assert.equal(await worker.get(font), 'a font');
  assert.equal(await worker.get('./gone.js'), 'error');
  assert.equal(await worker.get(tracker), undefined, 'other sites are left to the browser');
  assert.equal(await worker.get('./src/main.js', { method: 'POST' }), undefined);
});

test('a changed file is served once more from the cache and is new on the next visit', async () => {
  const address = `${SITE}content/index.js`;
  const site = { [address]: 'old' };
  const worker = startWorker(site);
  assert.equal(await worker.get('./content/index.js'), 'old', 'the first time it comes from the network');
  site[address] = 'new';
  assert.equal(await worker.get('./content/index.js'), 'old');
  assert.equal(await worker.get('./content/index.js'), 'new');
});

test('an update removes the old cache of this app and no other', async () => {
  const worker = startWorker({});
  for (const name of ['hld-mastery-v2-2.0.0', 'another-app']) worker.stores.set(name, new Map());
  await worker.fire('activate');
  assert.deepEqual([...worker.stores.keys()], ['another-app']);
});
