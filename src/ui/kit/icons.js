/**
 * The 3D icon set: pictures of metal objects, one per module and design category.
 * Three sizes exist. "small" is a front view for up to about 120 px, "map" is seen from the
 * board's angle, and "hero" is one large picture that can turn (turntable.js).
 */

const BASE = 'assets/icons3d/';

/** Order of the pictures on the two 5 × 5 sheets (map.webp, small.webp). */
export const SHEET = Object.freeze([
  ...['timer', 'calc', 'servers', 'bolt', 'db'],
  ...['replicas', 'shards', 'rings', 'nodes', 'queue'],
  ...['ring', 'plug', 'lock', 'monitor', 'puzzle'],
  ...['chat', 'play', 'pin', 'bars', 'card'],
  ...['mark', 'here', 'laptop', 'balancer', 'gear'],
]);

/** Objects that also exist as a large picture, from 21 angles. */
export const HEROES = Object.freeze(SHEET.slice(0, 20));

/** Module id → picture and color family. The families are the five regions of the board. */
const MODULE_LOOK = {
  'interview-method': ['timer', 'blue'],
  estimation: ['calc', 'blue'],
  'scaling-foundations': ['servers', 'blue'],
  caching: ['bolt', 'red'],
  databases: ['db', 'red'],
  replication: ['replicas', 'red'],
  partitioning: ['shards', 'red'],
  'transactions-consistency': ['rings', 'red'],
  'distributed-systems': ['nodes', 'purple'],
  'messaging-streaming': ['queue', 'purple'],
  reliability: ['ring', 'pink'],
  'apis-realtime': ['plug', 'pink'],
  security: ['lock', 'pink'],
  operations: ['monitor', 'pink'],
  patterns: ['puzzle', 'orange'],
};

const CATEGORY_LOOK = {
  'web-social': ['chat', 'blue'],
  'media-files': ['play', 'red'],
  location: ['pin', 'pink'],
  infrastructure: ['servers', 'blue'],
  'data-analytics': ['bars', 'purple'],
  'money-booking': ['card', 'orange'],
};

const look = ([icon, family]) => ({ icon, family });

/** New modules and categories work without a picture of their own until one is made. */
export const moduleLook = (id) => look(MODULE_LOOK[id] ?? ['puzzle', 'orange']);
export const categoryLook = (id) => look(CATEGORY_LOOK[id] ?? ['chat', 'blue']);
export const hasModuleLook = (id) => id in MODULE_LOOK;
export const hasCategoryLook = (id) => id in CATEGORY_LOOK;

function sprite(sheet, name) {
  const at = Math.max(0, SHEET.indexOf(name));
  return `<i class="sprite sheet-${sheet}" style="background-position:${(at % 5) * 25}% ${Math.floor(at / 5) * 25}%"></i>`;
}

/** One icon as HTML. Icons repeat what the text beside them says, so they are hidden from screen readers. */
export function icon(name, view = 'small') {
  const body = view === 'hero' ? `<img src="${heroPicture(name)}" alt="" draggable="false">` : sprite(view, name);
  return `<span class="icon" data-icon="${name}"${view === 'hero' ? ` data-turn="${name}"` : ''} aria-hidden="true">${body}</span>`;
}

/** The object from the front, 1440 px. */
export const heroPicture = (name) => `${BASE}hero/${name}.avif`;
/** The object from one of 21 angles, 0 to 20. The one in the middle is the large picture. */
export const turnPicture = (name, angle) =>
  angle === 10 ? heroPicture(name) : `${BASE}turn/${name}/${String(angle).padStart(2, '0')}.avif`;
/** Tells for each angle how far every point moves when the object turns (turntable.js). */
export const motionPicture = (name) => `${BASE}turn/${name}/motion.avif`;
