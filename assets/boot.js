/*
 * Runs before the first paint, so the design and theme you chose are there from the start.
 * The app calls the same functions later, when a switch is pressed (src/ui/kit/looks.js).
 * A classic script on purpose: modules only run after the page was painted.
 */
(function () {
  const KEY = 'hld-mastery:v2'; // APP.storageKey in src/config.js
  const FONTS = {
    board: {
      css: 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;500;600;700&family=Shantell+Sans:wght@500;600;700&display=swap',
      faces: ['400 18px "Atkinson Hyperlegible Next"', '700 18px "Atkinson Hyperlegible Next"', '600 24px "Shantell Sans"'],
    },
    deck: {
      css: 'https://fonts.googleapis.com/css2?family=Gabarito:wght@500..800&family=Figtree:wght@400..700&display=swap',
      faces: ['400 18px "Figtree"', '800 48px "Gabarito"'],
    },
  };
  const root = document.documentElement;
  const waiting = {};

  function saved() {
    try {
      return JSON.parse(localStorage.getItem(KEY))?.ui ?? {};
    } catch {
      return {}; // nothing saved yet, or storage is blocked
    }
  }

  /** Loads a design's fonts without holding the page back. Resolves when they can be used. */
  function fonts(design) {
    waiting[design] ??= new Promise((resolve, reject) => {
      const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FONTS[design].css, crossOrigin: 'anonymous' });
      link.onload = () => Promise.all(FONTS[design].faces.map((face) => document.fonts.load(face))).then(resolve, reject);
      link.onerror = () => reject(new Error('Fonts did not load'));
      document.head.append(link);
    });
    return waiting[design];
  }

  /** Without a saved choice the board opens, in the theme the computer uses. */
  function apply({ design, theme }) {
    const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.dataset.design = design in FONTS ? design : 'board';
    root.dataset.theme = theme === 'light' || theme === 'dark' ? theme : system;
    for (const link of document.querySelectorAll('link[data-for]')) {
      const media = link.dataset.for === root.dataset.design ? 'all' : 'not all';
      // Safari loads a stylesheet again when the attribute changes, and the page would be measured
      // without it. So once a sheet is here, the sheet itself is switched, which works at once.
      if (link.sheet) link.sheet.media.mediaText = media;
      else link.media = media;
    }
  }

  window.hldLook = { apply, fonts };
  apply(saved());
  fonts(root.dataset.design).catch(() => {});
})();
