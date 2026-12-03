/**
 * Hash router. Routes are shareable and survive reloads:
 *   #/                         home
 *   #/learn/:cardId            concept card
 *   #/review                   spaced-repetition session over due cards
 *   #/guided/:designId/:step   guided walkthrough (1-based step)
 *   #/practice/:designId/:q    practice set (1-based question)
 * Pure: parsing and formatting only, no window access.
 */

export const SECTIONS = Object.freeze(['home', 'learn', 'review', 'guided', 'practice']);

/** Parse a location hash into { section, id, step }. Unknown sections become "not-found". */
export function parseHash(hash = '') {
  const path = String(hash).replace(/^#\/?/, '').split('?')[0];
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
  const [section = 'home', id = null, rawStep = null] = segments;
  if (!SECTIONS.includes(section)) return { section: 'not-found', id: null, step: 1 };
  const parsed = Number.parseInt(rawStep, 10);
  return { section, id, step: Number.isFinite(parsed) && parsed > 0 ? parsed : 1 };
}

/** Build a hash href. Steps are only written when greater than 1 to keep URLs short. */
export function href(section = 'home', id = null, step = 1) {
  if (section === 'home') return '#/';
  let out = `#/${section}`;
  if (id) out += `/${encodeURIComponent(id)}`;
  if (id && step > 1) out += `/${step}`;
  return out;
}
