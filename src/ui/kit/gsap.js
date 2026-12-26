/**
 * GSAP comes as classic scripts (assets/vendor/gsap), which index.html loads before the app.
 * This module hands it to the other files, so each one says where it gets it from.
 */
const { gsap, DrawSVGPlugin } = window;
gsap.registerPlugin(DrawSVGPlugin);

export { gsap };
