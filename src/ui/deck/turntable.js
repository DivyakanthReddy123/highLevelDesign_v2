/**
 * Draws one object from any side, as sharp as the pictures it was rendered in.
 *
 * Every object exists from 21 angles, 2.1° apart. Fading one into the next would show each edge twice,
 * so there is a motion picture as well: it tells how far every point moves when the object turns by one
 * angle. With it, the graphics chip slides the two nearest pictures to the angle in between, where they
 * meet.
 */
import { motionPicture, turnPicture } from '../kit/icons.js';

export const MIDDLE = 10; // the angle of the still picture
export const LAST = 20;

const outwards = Array.from({ length: LAST + 1 }, (_, i) => MIDDLE + Math.ceil(i / 2) * (i % 2 ? 1 : -1)); // 10, 11, 9, 12 …
/** Every second angle is enough to turn. The ones between them make the movement finer. */
export const COARSE = outwards.filter((angle) => angle % 2 === 0);
export const FINE = outwards.filter((angle) => angle % 2 === 1);

/** The nearest pictures on both sides of an angle, or twice the same when there is one for it. */
export const neighbors = (known, angle) => [
  Math.max(...known.filter((one) => one <= angle)),
  Math.min(...known.filter((one) => one >= angle)),
];

const VERTEX = `#version 300 es
in vec2 corner;
out vec2 at;
void main() {
  at = vec2(corner.x, -corner.y) * .5 + .5;
  gl_Position = vec4(corner, 0, 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;                      // a place on the picture, from 0 to 1
out vec4 color;
uniform float angle;             // the angle to show
uniform vec2 angles;             // the ones there are pictures of, on both sides
uniform sampler2D before, after; // these pictures
uniform sampler2D motion;        // red, green: how far a point moves per angle; blue: how near it is

const vec2 CELLS = vec2(7, 3);   // the motion picture has one cell per angle
const float REACH = .044;        // the motion between the darkest and the brightest value
const float SLACK = .0012;       // a point counts as found when it is this close, about 2 px

vec3 move(vec2 place, float picture) {
  vec2 cell = vec2(mod(picture, CELLS.x), floor(picture / CELLS.x));
  vec3 value = texture(motion, (cell + clamp(place, .002, .998)) / CELLS).rgb;
  return vec3((value.rg - 128. / 255.) * REACH, value.b);
}

/** What a picture shows here once the object has turned on. Also how near that is, and how far off the search ended. */
vec4 turned(sampler2D pixels, float picture, out float near, out float off) {
  float by = angle - picture;
  // Begins with the nearest surface around, so a front edge is found before what lies behind it.
  vec3 found = move(at, picture);
  for (int i = 0; i < 4; i++) {
    vec3 beside = move(at + .009 * vec2(i % 2 * 2 - 1, i / 2 * 2 - 1), picture);
    if (beside.z > found.z) found = beside;
  }
  vec2 from = at - by * found.xy;
  for (int i = 0; i < 4; i++) from = at - by * move(from, picture).xy;
  found = move(from, picture);
  near = found.z;
  off = distance(from + by * found.xy, at);
  return texture(pixels, from);
}

void main() {
  vec2 near, off;
  vec4 a = turned(before, angles.x, near.x, off.x);
  vec4 b = turned(after, angles.y, near.y, off.y);
  float way = angles.x == angles.y ? 0. : (angle - angles.x) / (angles.y - angles.x);
  // The closer angle counts more. A picture that does not show this point, or shows what is covered now, hardly counts.
  vec2 weight = vec2(1. - way, way) * (exp(-off * off / (SLACK * SLACK)) + 1e-4);
  weight *= 1.001 - smoothstep(.03, .07, near.yx - near.xy);
  color = (a * weight.x + b * weight.y) / (weight.x + weight.y);
}`;

export const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

/** Resolves to null when there is no such file: without a network, or when it is not needed anymore. */
const file = (url, signal) =>
  fetch(url, { signal })
    .then((response) => (response.ok ? response.blob() : null))
    .catch(() => null);
const decode = (data, options) => (data ? createImageBitmap(data, options).catch(() => null) : null);

/** Compiles the program and gives it its one triangle, which covers everything. Returns where its numbers go. */
function prepare(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const place = (name) => gl.getUniformLocation(program, name);
  ['before', 'after', 'motion'].forEach((name, unit) => gl.uniform1i(place(name), unit));
  return { angle: place('angle'), angles: place('angles') };
}

/** `onLost` is called when the graphics chip was reset and the canvas is empty. Null without WebGL 2. */
export function createTurntable(onLost) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const at = prepare(gl);
  const frames = [gl.createFramebuffer(), gl.createFramebuffer()];
  const pictures = new Map(); // angle → texture
  let motion = null;
  let object = null; // { name, size }
  let shown = null; // the angle on the canvas, or null while it does not show this object yet
  let loading = new AbortController();

  function texture(width, height, levels = 1) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
  }

  /**
   * Brings a picture into graphics memory. Small screens get it smaller, which saves up to three quarters.
   * That happens there too, because the browser would hold up the page for it. The picture is halved as often
   * as it goes, and the rest is done in one step: a single large step would leave jagged edges.
   */
  function upload(image, size = image.width) {
    const { width, height } = image;
    const halves = Math.floor(Math.log2(width / size));
    const whole = texture(width, height, halves + 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
    image.close();
    if (size > width * 0.8) return whole;
    gl.generateMipmap(gl.TEXTURE_2D);
    const fitted = texture(size, size);
    [gl.READ_FRAMEBUFFER, gl.DRAW_FRAMEBUFFER].forEach((end, i) => {
      gl.bindFramebuffer(end, frames[i]);
      gl.framebufferTexture2D(end, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, [whole, fitted][i], [halves, 0][i]);
    });
    gl.blitFramebuffer(0, 0, width >> halves, height >> halves, 0, 0, size, size, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(whole);
    return fitted;
  }

  /** Drops the pictures from memory. The canvas goes on showing the last one. */
  function clear() {
    loading.abort();
    for (const one of [motion, ...pictures.values()]) gl.deleteTexture(one);
    pictures.clear();
    motion = object = shown = null;
    gl.flush(); // without this, the memory would only come back with the next picture
  }

  function show(angle) {
    if (!pictures.size) return;
    if (shown === null) {
      canvas.width = canvas.height = object.size;
      gl.viewport(0, 0, object.size, object.size);
    }
    shown = Math.min(LAST, Math.max(0, angle));
    const nearest = neighbors([...pictures.keys()], shown);
    [...nearest.map((one) => pictures.get(one)), motion].forEach((one, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, one);
    });
    gl.uniform1f(at.angle, shown);
    gl.uniform2f(at.angles, ...nearest);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Pictures are unpacked one after the other, and each goes to the graphics chip in a frame of its own. So the page never has to wait. */
  async function add(angles) {
    const { signal } = loading;
    const { name, size } = object;
    const files = angles.map((angle) => file(turnPicture(name, angle), signal));
    for (const [i, coming] of files.entries()) {
      const image = await decode(await coming, { premultiplyAlpha: 'premultiply' });
      await nextFrame();
      if (signal.aborted || !image) {
        image?.close();
        return false;
      }
      pictures.set(angles[i], upload(image, size));
      if (shown !== null) show(shown); // it may have been between two pictures and has its own now
    }
    return true;
  }

  /**
   * Gets an object. `size` is its width in real pixels: the canvas has one for each of them, so nothing is
   * soft. Resolves to true when the object can turn.
   */
  async function load(name, size) {
    clear();
    object = { name, size };
    loading = new AbortController();
    const { signal } = loading;
    const exact = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    const moves = file(motionPicture(name), signal);
    const there = await add(COARSE);
    const image = there && (await decode(await moves, exact));
    if (signal.aborted || !image) return false;
    motion = upload(image);
    return true;
  }

  /** Gets the angles in between as well, once. */
  function refine() {
    if (!object || object.fine) return;
    object.fine = true;
    add(FINE);
  }

  canvas.addEventListener('webglcontextlost', onLost);

  /** Takes it off the page and gives all memory back. */
  function close() {
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.remove();
    clear();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  return { canvas, load, refine, show, clear, close };
}
