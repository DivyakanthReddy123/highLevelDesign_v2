/** Geometry of the board: everything lies on one plane, seen from above at the same angle. */

const K = Math.SQRT1_2;
const TILT = K * Math.sin((32 * Math.PI) / 180);

/** Board position (x runs down to the right, z down to the left) to flat screen units. */
export const project = (x, z) => [(x - z) * K, (x + z) * TILT];

/** SVG transform that lays a drawing flat on the board. */
export const lie = (scale, left, top) => `matrix(${K * scale} ${TILT * scale} ${-K * scale} ${TILT * scale} ${left} ${top})`;

/** Platforms are 3.5 units wide, so a platform in pixels is 3.5 × scale. */
export const PLATFORM = 3.5;

/** The platform under every object: a rounded square with a face, a side and a bright rim. */
export const SLAB = (() => {
  const height = 0.26;
  const half = 1.2;
  const corner = 0.36;
  const reach = 2 * (half - corner) * K + corner;
  const face = (cls, y, inset = 0) =>
    `<rect class="${cls}" x="${inset - half}" y="${inset - half}" width="${2 * (half - inset)}" height="${2 * (half - inset)}" rx="${corner - inset}" transform="matrix(${K} ${TILT} ${-K} ${TILT} 0 ${y})"/>`;
  return `<svg class="slab" viewBox="-1.75 -1.75 3.5 3.5" aria-hidden="true">${face('sd', height)}<rect class="sd" x="${-reach}" y="0" width="${2 * reach}" height="${height}"/>${face('tp', 0)}${face('rm', 0, 0.03)}</svg>`;
})();
