#!/usr/bin/env node
/**
 * Validate content.  Usage:
 *   npm run validate                         all content; errors fail, warnings are reported
 *   npm run validate -- --strict             warnings fail too (release gate)
 *   npm run validate -- --quiet              print only the summary line
 *   npm run validate -- --file <path> [...]  validate only the given module/design files, so
 *                                            one file can be checked while others are mid-edit
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateContent } from './lib/validate-content.js';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const quiet = args.includes('--quiet');
const fileArgs = args.includes('--file') ? args.slice(args.indexOf('--file') + 1).filter((a) => !a.startsWith('--')) : [];

async function loadContent() {
  if (!fileArgs.length) return import('../content/index.js');
  const { sources } = await import('../content/sources.js').then((m) => ({ sources: m.SOURCES }));
  const { categories } = await import('../content/index.js').catch(() => ({ categories: [] }));
  const modules = [];
  const designs = [];
  for (const file of fileArgs) {
    const mod = await import(pathToFileURL(path.resolve(file)).href);
    if (mod.guided) designs.push(mod);
    else if (mod.default) modules.push(mod.default);
    else throw new Error(`${file} exports neither a module (default) nor a design (guided)`);
  }
  // Designs reference concept cards: collect ids from every fundamentals file that imports cleanly.
  const knownCardIds = [];
  if (designs.length) {
    const dir = path.resolve('content/fundamentals');
    for (const name of (await import('node:fs')).readdirSync(dir).filter((f) => f.endsWith('.js'))) {
      try {
        const m = await import(pathToFileURL(path.join(dir, name)).href);
        knownCardIds.push(...(m.default?.cards ?? []).map((c) => c.id));
      } catch {
        /* a file being edited elsewhere; its ids are simply unknown here */
      }
    }
  }
  return { modules, designs, categories, sources, partial: true, knownCardIds };
}

const content = await loadContent();
const { errors, warnings, stats } = validateContent(content, {
  strict,
  partial: Boolean(content.partial),
  knownCardIds: content.knownCardIds ?? [],
});

if (!quiet) {
  for (const w of warnings) console.warn(`warn  ${w}`);
  for (const e of errors) console.error(`error ${e}`);
}
const s = stats;
console.log(
  `\n${s.modules} modules · ${s.cards} cards · ${s.designs} designs · ${s.practice} practice sets` +
    ` · quiz answers A/B/C/D ${s.answerSlots.join('/')}\n${errors.length} error(s), ${warnings.length} warning(s)${strict ? ' [strict]' : ''}`,
);
process.exitCode = errors.length ? 1 : 0;
