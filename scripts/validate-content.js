#!/usr/bin/env node
/**
 * Validate all content.  Usage:
 *   npm run validate              errors fail, warnings are reported
 *   npm run validate -- --strict  warnings fail too (release gate)
 *   npm run validate -- --quiet   print only the summary line
 */
import * as content from '../content/index.js';
import { validateContent } from './lib/validate-content.js';

const strict = process.argv.includes('--strict');
const quiet = process.argv.includes('--quiet');
const { errors, warnings, stats } = validateContent(content, { strict });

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
