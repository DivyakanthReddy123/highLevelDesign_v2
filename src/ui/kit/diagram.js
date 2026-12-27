/** Draws and plays the system diagrams of flows.js. Each design brings its own stage for them. */
import { gsap } from './gsap.js';
import { $, $$, esc, still } from './dom.js';
import { icon } from './icons.js';

const HINT = 'Pick a request to follow it through the system.';
const HOLD = 1.15; // seconds to read one hop

/** Plays a flow hop by hop on whatever drew the nodes. `stage` = { say, start, move, end }. */
export function runner(el, spec, stage) {
  let timeline = null;
  const tabs = $$('[data-flow]', el);
  const node = (id) => $(`[data-n="${id}"]`, el);
  const line = (a, b) => $(`[data-e="${a} ${b}"], [data-e="${b} ${a}"]`, el);
  const land = (id) => {
    const picture = $('.icon', node(id));
    if (picture) gsap.fromTo(picture, { scale: 1.16 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1,.45)' });
  };

  function play(at) {
    timeline?.kill();
    const { hops } = spec.flows[at];
    tabs.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.flow) === at)));
    $$('.on', el).forEach((n) => n.classList.remove('on'));
    el.classList.add('running');
    for (const [from, to, , via = []] of hops) {
      const path = [from, ...via, to];
      path.forEach((id, i) => {
        node(id).classList.add('on');
        if (i) line(path[i - 1], id)?.classList.add('on');
      });
    }
    if (still()) {
      stage.say.textContent = hops.map((h) => h[2]).join(' ');
      return;
    }
    timeline = gsap.timeline().add(stage.start(hops[0][0]));
    hops.forEach(([, to, text, via = []], i) => {
      timeline.add(() => {
        stage.say.textContent = `${i + 1}. ${text}`;
        gsap.fromTo(stage.say, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.3 });
      });
      for (const id of [...via, to]) stage.move(timeline, id);
      timeline.add(() => land(to)).to({}, { duration: HOLD });
    });
    timeline.add(() => stage.end());
  }

  tabs.forEach((b) => b.addEventListener('click', () => play(Number(b.dataset.flow))));
}

/** Flat drawing: nodes on a grid with straight lines between them. */
export function flatDiagram(el, spec) {
  const at = (id) => {
    const [column, row] = spec.nodes[id];
    return [((column + 0.5) / spec.columns) * 100, ((row + 0.5) / spec.rows) * 100];
  };
  const nodes = Object.entries(spec.nodes).map(([id, [, , picture, name]]) => {
    const [x, y] = at(id);
    return `<div class="dg-n" data-n="${id}" style="left:${x}%;top:${y}%">${icon(picture)}<span>${esc(name)}</span></div>`;
  });
  el.innerHTML = `<div class="dg-tabs" role="group" aria-label="Pick a request">${spec.flows
    .map((f, i) => `<button type="button" data-flow="${i}" aria-pressed="false">${esc(f.name)}</button>`)
    .join('')}</div>
    <div class="dg-map" style="--c:${spec.columns};--r:${spec.rows}">
      <svg aria-hidden="true">${spec.edges.map(([a, b]) => `<path data-e="${a} ${b}"/>`).join('')}</svg>${nodes.join('')}
      <b class="dg-dot" aria-hidden="true"></b>
    </div>
    <p class="dg-say" aria-live="polite">${HINT}</p>`;
  const map = $('.dg-map', el);
  const dot = $('.dg-dot', el);

  /** Lines stop short of the pictures and names. Measured without transforms, so it is right while pictures still land. */
  function drawLines() {
    const box = (id) => {
      const n = $(`[data-n="${id}"]`, map);
      const picture = $('.icon', n);
      const top = n.offsetTop - n.offsetHeight / 2;
      return {
        x: n.offsetLeft,
        y: top + picture.offsetTop + picture.offsetHeight / 2,
        halfWidth: picture.offsetWidth * 0.43,
        halfHeight: picture.offsetHeight * 0.4,
        bottom: top + n.offsetHeight,
      };
    };
    for (const path of $$('[data-e]', map)) {
      const [a, b] = path.dataset.e.split(' ').map(box);
      let [x1, y1, x2, y2] = [a.x, a.y, b.x, b.y];
      if (Math.abs(y1 - y2) < 16) {
        const side = Math.sign(x2 - x1);
        x1 += side * a.halfWidth;
        x2 -= side * b.halfWidth;
        y1 = y2 = (y1 + y2) / 2;
      } else if (y2 > y1) {
        y1 = a.bottom + 5;
        y2 -= b.halfHeight + 3;
      } else {
        y1 -= a.halfHeight + 3;
        y2 = b.bottom + 7;
      }
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const wing = (d) => `${(x2 - 8 * Math.cos(angle + d)).toFixed(1)} ${(y2 - 8 * Math.sin(angle + d)).toFixed(1)}`;
      const tip = `${x2.toFixed(1)} ${y2.toFixed(1)}`;
      path.setAttribute('d', `M${x1.toFixed(1)} ${y1.toFixed(1)}L${tip}M${wing(0.66)}L${tip}L${wing(-0.66)}`);
    }
  }
  drawLines();
  new ResizeObserver(drawLines).observe(map);

  const place = (id) => {
    const [x, y] = at(id);
    return { left: `${x}%`, top: `calc(${y}% - 9px)` };
  };
  runner(el, spec, {
    say: $('.dg-say', el),
    start: (id) => {
      gsap.set(dot, { ...place(id), scale: 0, opacity: 1 });
      return gsap.to(dot, { scale: 1, duration: 0.3, ease: 'back.out(2.5)' });
    },
    move: (timeline, id) => timeline.to(dot, { ...place(id), duration: 0.55, ease: 'power2.inOut' }),
    end: () => gsap.to(dot, { scale: 0, duration: 0.25, ease: 'power2.in' }),
  });
}

export { HINT };
