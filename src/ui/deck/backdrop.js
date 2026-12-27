/**
 * The silk behind the page: long waves of light in the room's four colors. The graphics chip
 * paints it once and then leaves it still; it only moves while one room turns into the next.
 * Without WebGL the page keeps the plain gradient from deck.css.
 */
import { gsap } from '../kit/gsap.js';
import { moving } from '../kit/dom.js';

const VERTEX = `
attribute vec2 corner;
varying vec2 v;
void main() {
  v = corner * .5 + .5;
  gl_Position = vec4(corner, 0., 1.);
}`;

const FRAGMENT = `
precision highp float;
varying vec2 v;
uniform vec2 size;      // canvas in pixels
uniform vec3 before[4]; // colors of the room we leave
uniform vec3 after[4];  // colors of the room we enter
uniform vec2 origin;    // where the new room floods in from
uniform float flood;    // 0 = old room, 1 = new room
uniform float reach;    // distance from the origin to the farthest corner
uniform float time;
uniform float night;    // 1 in the dark theme

float noise(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
mat2 turned(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
float brightness(vec3 c) {
  return dot(pow(c, vec3(2.2)), vec3(.2126, .7152, .0722));
}
/** A color along the way from the first to the last of the four. */
vec3 ramp(vec3 c[4], float t) {
  t = clamp(t, 0., 1.) * 3.;
  if (t < 1.) return mix(c[0], c[1], smoothstep(0., 1., t));
  if (t < 2.) return mix(c[1], c[2], smoothstep(0., 1., t - 1.));
  return mix(c[2], c[3], smoothstep(0., 1., t - 2.));
}
/** Six folds, bright along the crest and melting away below it. They grow toward the right, away from the words. */
vec3 silk(vec2 p, vec3 c[4]) {
  float side = size.x / size.y * .5;
  vec3 o = mix(c[0], mix(c[0], c[3], .55), smoothstep(-.6, .7, p.y + .3 * p.x));
  float grow = smoothstep(-1.15 * side, .05 * side, p.x);
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    vec2 q = turned(-.50 + .085 * k) * (p - vec2(.34 * side, -.44 + .175 * k));
    float crest = .155 * sin(q.x * (1.55 + .16 * k) + k * 1.25 + .3 + time) + .045 * sin(q.x * 3.3 + k * 2.3 - time * 1.3);
    float d = q.y - crest;
    float below = smoothstep(-.0035, .0035, d);
    vec3 fold = ramp(c, .24 + .145 * k + .05 * q.x);
    vec3 lit = night > .5 ? fold * 1.55 + .06 : mix(fold, vec3(1.), .62);
    fold = mix(fold, lit, exp(-d * 15.));
    fold = mix(fold, mix(fold, c[2], .35), smoothstep(0., .35, d));
    o *= 1. - (night > .5 ? .28 : .09) * exp(-max(0., -d) * 15.) * (1. - below) * grow;
    o = mix(o, fold, below * mix(1., exp(-max(d, 0.) * 1.5), .75) * (.22 + .78 * grow));
  }
  o = clamp(o, 0., 1.);
  // Text lies on the silk, so it never gets too bright at night or too dark by day.
  float y = brightness(o);
  if (night > .5) return y > .135 ? o * pow(.135 / y, .4545) : o;
  return y < .40 ? mix(o, vec3(1.), (.40 - y) / (1.02 - y) * 1.15) : o;
}
void main() {
  vec2 p = vec2(v.x - .5, .5 - v.y);
  p.x *= size.x / size.y;
  vec3 o = silk(p, before);
  if (flood > 0.) {
    vec2 q = p - origin;
    float d = length(q) + .05 * sin(atan(q.y, q.x) * 4. + time * 3.) * (1. - flood);
    float r = flood * reach;
    o = mix(o, silk(p, after), smoothstep(r, r - .16 - .2 * flood, d));
  }
  float grain = noise(gl_FragCoord.xy * .7317 + 3.1) - .5;
  gl_FragColor = vec4(o + grain * (night > .5 ? .012 : .018), 1.);
}`;

const UNIFORMS = ['size', 'before', 'after', 'origin', 'flood', 'reach', 'time', 'night'];
const toNumbers = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** A room is { colors: four hex colors, night: boolean }. */
export function createBackdrop(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) {
    canvas.remove();
    return { paint() {}, go() {}, close() {} };
  }
  const listening = new AbortController();
  const wave = { flood: 0, time: 0 };
  let at = {};
  let now = null;
  let next = null;
  let tween = null;
  let origin = [0, 0];

  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  }

  function boot() {
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle covers it all
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
  }

  /** Sharp for the still picture, coarser while it moves, so every frame arrives in time. */
  function draw(sharp) {
    if (!now || gl.isContextLost()) return;
    const ratio = Math.min(devicePixelRatio || 1, sharp ? 2 : 1.25);
    const width = Math.round(innerWidth * ratio);
    const height = Math.round(innerHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const colors = (room) => new Float32Array(room.colors.flatMap(toNumbers));
    gl.viewport(0, 0, width, height);
    gl.uniform2f(at.size, width, height);
    gl.uniform3fv(at.before, colors(now));
    gl.uniform3fv(at.after, colors(next ?? now));
    gl.uniform2f(at.origin, ...origin);
    gl.uniform1f(at.flood, next ? wave.flood : 0);
    gl.uniform1f(at.reach, Math.hypot(Math.abs(origin[0]) + innerWidth / innerHeight / 2, Math.abs(origin[1]) + 0.5) + 0.42);
    gl.uniform1f(at.time, wave.time);
    gl.uniform1f(at.night, now.night ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function paint(room) {
    tween?.kill();
    [tween, next, now] = [null, null, room];
    draw(true);
  }

  /** The new room floods in from a point on the page, given as [x, y] in pixels. */
  function go(room, [x, y] = [innerWidth / 2, innerHeight * 0.8]) {
    if (!now || !moving() || now.night !== room.night) return paint(room);
    if (next) now = next;
    tween?.kill();
    next = room;
    wave.flood = 0;
    origin = [(x - innerWidth / 2) / innerHeight, (y - innerHeight / 2) / innerHeight];
    tween = gsap
      .timeline({ onUpdate: () => draw(false), onComplete: () => paint(room) })
      .to(wave, { flood: 1, duration: 0.95, ease: 'power2.inOut' }, 0)
      .to(wave, { time: wave.time + 0.85, duration: 1.5, ease: 'power3.out' }, 0);
  }

  boot();
  const { signal } = listening;
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault(), { signal });
  canvas.addEventListener('webglcontextrestored', () => (boot(), draw(true)), { signal });
  let frame = 0;
  const onResize = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => draw(!tween));
  };
  addEventListener('resize', onResize, { signal });

  /** Gives the graphics memory back when the other design takes over. */
  function close() {
    listening.abort();
    tween?.kill();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  return { paint, go, close };
}
