/** Pictures, colors, diagrams that run, and the choice of design and theme before the first paint. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as content from '../content/index.js';
import { APP } from '../src/config.js';
import { buildContentIndex } from '../src/core/content.js';
import {
  categoryLook,
  hasCategoryLook,
  hasModuleLook,
  HEROES,
  heroPicture,
  moduleLook,
  motionPicture,
  SHEET,
  turnPicture,
} from '../src/ui/kit/icons.js';
import { allDiagrams, diagramFor } from '../src/ui/kit/flows.js';
import { DAY, NIGHT } from '../src/ui/deck/rooms.js';
import { COARSE, FINE, LAST, MIDDLE, neighbors } from '../src/ui/deck/turntable.js';

const index = buildContentIndex(content);
const file = (path) => new URL(`../${path}`, import.meta.url);

test('every module and category has its own picture', () => {
  for (const m of index.modules) assert.ok(hasModuleLook(m.id), `add module "${m.id}" to MODULE_LOOK in src/ui/kit/icons.js`);
  for (const c of index.categories) assert.ok(hasCategoryLook(c.id), `add category "${c.id}" to CATEGORY_LOOK in src/ui/kit/icons.js`);
  const icons = index.modules.map((m) => moduleLook(m.id).icon);
  assert.equal(new Set(icons).size, icons.length, 'two modules share a picture');
});

test('every object has a large picture, all of its angles and a room in both themes', () => {
  const used = [...index.modules.map((m) => moduleLook(m.id)), ...index.categories.map((c) => categoryLook(c.id))].map((l) => l.icon);
  for (const name of used) assert.ok(HEROES.includes(name), `${name} has no large picture`);
  for (const name of HEROES) {
    const angles = [...COARSE, ...FINE].map((angle) => turnPicture(name, angle));
    for (const path of [heroPicture(name), motionPicture(name), ...angles]) assert.ok(fs.existsSync(file(path)), `${path} is missing`);
    for (const colors of [DAY[name], NIGHT[name]]) {
      assert.equal(colors?.length, 4, `${name} needs four colors`);
      for (const color of colors) assert.match(color, /^#[0-9a-f]{6}$/);
    }
  }
});

test('an object turns through the nearest angles that have loaded', () => {
  const all = [...COARSE, ...FINE].sort((a, b) => a - b);
  assert.deepEqual(all, [...Array(LAST + 1).keys()]);
  assert.equal(COARSE[0], MIDDLE, 'the angle of the still picture comes first');
  assert.ok(COARSE.includes(0) && COARSE.includes(LAST), 'the first half already reaches both ends');
  assert.deepEqual(neighbors(COARSE, 7.3), [6, 8]);
  assert.deepEqual(neighbors(all, 7.3), [7, 8]);
  assert.deepEqual(neighbors(all, 7), [7, 7], 'an angle with a picture of its own is shown as it is');
});

test('a module without a picture of its own still gets one', () => {
  assert.ok(SHEET.includes(moduleLook('brand-new').icon));
  assert.ok(SHEET.includes(categoryLook('brand-new').icon));
});

test('diagrams that run belong to a step and only name parts they have', () => {
  for (const [key, spec] of allDiagrams()) {
    const [design, step] = key.split('/');
    assert.ok(index.guidedById.get(design)?.steps[step - 1]?.diagram, `${key} is not a step with a diagram`);
    assert.equal(diagramFor(design, Number(step)), spec);
    const { nodes, edges, flows } = spec;
    const joined = (a, b) => edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
    const places = Object.values(nodes).map(([column, row, icon, name]) => {
      assert.ok(column < spec.columns && row < spec.rows, `${key}: ${name} is off the grid`);
      assert.ok(SHEET.includes(icon), `${key}: no picture called ${icon}`);
      return `${column},${row}`;
    });
    assert.equal(new Set(places).size, places.length, `${key}: two parts stand on one place`);
    for (const id of edges.flat()) assert.ok(nodes[id], `${key}: unknown part ${id}`);
    for (const { name, hops } of flows) {
      for (const [from, to, text, via = []] of hops) {
        const path = [from, ...via, to];
        assert.ok(text, `${key}: a hop of "${name}" says nothing`);
        for (let i = 1; i < path.length; i += 1) {
          assert.ok(joined(path[i - 1], path[i]), `${key}: nothing joins ${path[i - 1]} and ${path[i]} in "${name}"`);
        }
      }
    }
  }
});

/** Runs assets/boot.js like a browser does and returns what it did to the page. */
function boot({ saved, dark = false }) {
  const sheets = ['board', 'deck'].map((name) => ({ dataset: { for: name }, media: '' }));
  const added = [];
  const window = {};
  const root = { dataset: {} };
  const asked = [];
  vm.runInNewContext(fs.readFileSync(file('assets/boot.js'), 'utf8'), {
    window,
    matchMedia: () => ({ matches: dark }),
    localStorage: {
      getItem(key) {
        asked.push(key);
        if (saved instanceof Error) throw saved;
        return saved ?? null;
      },
    },
    document: {
      documentElement: root,
      querySelectorAll: () => sheets,
      createElement: () => ({}),
      head: { append: (link) => added.push(link.href) },
      fonts: { load: async () => {} },
    },
  });
  const active = sheets.filter((s) => s.media === 'all').map((s) => s.dataset.for);
  return { ...root.dataset, active, fonts: added, look: window.hldLook, root, sheets, asked };
}

test('the page opens in the design and theme that were chosen last', () => {
  const page = boot({ saved: JSON.stringify({ ui: { design: 'deck', theme: 'dark' } }) });
  assert.deepEqual([page.design, page.theme, ...page.active], ['deck', 'dark', 'deck']);
  assert.deepEqual(page.asked, [APP.storageKey], 'boot.js reads what the store writes');
  assert.equal(page.fonts.length, 1, 'only the fonts of the open design are loaded');
});

test('without a choice the board opens in the theme of the computer', () => {
  for (const saved of [undefined, '{}', 'not json', '{"ui":{"design":"gone","theme":"blue"}}', new Error('blocked')]) {
    for (const dark of [true, false]) {
      const page = boot({ saved, dark });
      assert.deepEqual([page.design, page.theme, ...page.active], ['board', dark ? 'dark' : 'light', 'board'], String(saved));
    }
  }
});

test('a switch changes the page that is open, on the stylesheets that are already loaded', () => {
  const page = boot({});
  const before = page.sheets.map((s) => s.media);
  for (const s of page.sheets) s.sheet = { media: { mediaText: s.media } };
  page.look.apply({ design: 'deck', theme: 'dark' });
  assert.deepEqual({ ...page.root.dataset }, { design: 'deck', theme: 'dark' });
  assert.deepEqual(
    page.sheets.map((s) => s.sheet.media.mediaText),
    ['not all', 'all'],
  );
  // Safari would load the files again, and draw the page without its styles until they are back.
  assert.deepEqual(
    page.sheets.map((s) => s.media),
    before,
  );
});
