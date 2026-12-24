import { load } from "../../tools/blood.js"
import * as S from "./shaders.js"
import * as M from "./meshes.js"

// ================================================================ Blood
const { b, alloc, f32, size } = load()
const SEED = Number(new URLSearchParams(location.hash.slice(1)).get("seed")) || 2026
const N = b.aquarium_total(), SPECIES_LIST = 8, STRIDE_LEN = 16, FLAKES = 120, BUBBLES = 220, N_ROCKS = 26, N_PLANTS = 150
const SCENERY = N_ROCKS * 4 + N_PLANTS * 6, BOXES = 16 * 7 * 8
const pFishes = alloc(N * STRIDE_LEN * 4), pGrid = alloc((BOXES + N) * 4), pFood = alloc(FLAKES * 16),
  pScn = alloc(SCENERY * 4), pInp = alloc(9 * 4), pBubbles = alloc(BUBBLES * 16)
f32(pFood, FLAKES * 4).fill(0); f32(pBubbles, BUBBLES * 4).fill(0); f32(pInp, 9).fill(0)
b.aquarium_populate(pFishes, N * STRIDE_LEN, SEED)
b.aquarium_scenery(pScn, SCENERY, SEED)
const scn = f32(pScn, SCENERY).slice()
const bands = []
for (let e = 0, ini = 0; e < SPECIES_LIST; e++) { const q = b.aquarium_how_many(e); bands.push([ini, q]); ini += q }

// ================================================================ WebGL
const screen = document.getElementById("screen")
const gl = screen.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" })
if (!gl) { document.getElementById("tip").textContent = "This browser does not support WebGL2."; throw Error("no WebGL2") }
gl.getExtension("EXT_color_buffer_float"); gl.getExtension("OES_texture_float_linear")

// Open without a hitch: each heavy stage waits for the next frame.
const breathe = () => new Promise(r => requestAnimationFrame(r))
const parallel = gl.getExtension("KHR_parallel_shader_compile")
function program(vs, fs) {
  const p = gl.createProgram(), parts = []
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s)
    gl.attachShader(p, s); parts.push(s)
  }
  gl.linkProgram(p)
  return { p, parts, u: {} }
}
async function check(x) {
  if (parallel) while (!gl.getProgramParameter(x.p, parallel.COMPLETION_STATUS_KHR)) await breathe()
  if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) throw Error(x.parts.map(s => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(x.p))
  const n = gl.getProgramParameter(x.p, gl.ACTIVE_UNIFORMS)
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(x.p, i).name.replace("[0]", ""); x.u[name] = gl.getUniformLocation(x.p, name) }
}
const P = {}
for (const [name, vs, fs] of [
  ["caustic", S.screenVS, S.causticFS], ["background", S.screenVS, S.backgroundFS], ["sup", S.surfaceVS, S.surfaceFS],
  ["sand", S.sandVS, S.sandFS], ["rock", S.solidVS, S.rockFS], ["plant", S.plantVS, S.plantFS],
  ["fish", S.fishVS, S.fishFS], ["food", S.foodVS, S.foodFS], ["bubble", S.bubbleVS, S.bubbleFS],
  ["dust", S.dustVS, S.dustFS], ["rays", S.screenVS, S.raysFS], ["down", S.screenVS, S.downFS], ["final", S.screenVS, S.finalFS],
]) { P[name] = program(vs, fs); await breathe() }
for (const x of Object.values(P)) await check(x)

function buffer(data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
  const x = gl.createBuffer(); gl.bindBuffer(target, x); gl.bufferData(target, data, usage); return x
}
// Builds a drawable object: fixed mesh + per-instance attributes (vec4 from location 4 on).
function object(mesh, inst, vec4s = 0, shift = 0) {
  const gap = gl.createVertexArray(); gl.bindVertexArray(gap)
  if (mesh) {
    buffer(mesh.v)
    let o = 0
    for (const [loc, size] of [[0, 3], [1, 3], [2, 2], [3, 1]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, M.F * 4, o * 4); o += size }
    buffer(mesh.i, gl.ELEMENT_ARRAY_BUFFER)
  }
  if (inst) {
    gl.bindBuffer(gl.ARRAY_BUFFER, inst)
    for (let k = 0; k < vec4s; k++) {
      gl.enableVertexAttribArray(4 + k)
      gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, vec4s * 16, shift + k * 16)
      gl.vertexAttribDivisor(4 + k, 1)
    }
  }
  gl.bindVertexArray(null)
  return { gap, n: mesh?.i.length ?? 0 }
}

// Fish: a single buffer, filled from Blood's memory every frame.
const bufFishes = buffer(N * STRIDE_LEN * 4, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW)
const fishes = []
for (let e = 0; e < SPECIES_LIST; e++) {
  const [ini, q] = bands[e], m = M.fish(e)
  fishes.push({ ...object(m, bufFishes, 4, ini * STRIDE_LEN * 4), q, solid: m.solid })
  await breathe()
}
const bufFood = buffer(FLAKES * 16, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), foodObj = object(null, bufFood, 1)
const bufBubbles = buffer(BUBBLES * 16, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), bubbleObj = object(null, bufBubbles, 1)

const sand = object(M.sand((x, z) => b.aquarium_height(x, z)))
const surface = object(M.plane(14, 90, 2))
await breathe()

// Scenery rocks (from Blood) in three shapes, plus scattered gravel just for looks.
const lottery = (() => { let s = SEED; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
const perShape = [[], [], []]
for (let i = 0; i < N_ROCKS; i++) perShape[i % 3].push(scn[i * 4], scn[i * 4 + 1], scn[i * 4 + 2], scn[i * 4 + 3], lottery() * 6.3, i, 0, 0)
const gravel = []
for (let i = 0; i < 520; i++) {
  const x = (lottery() - 0.5) * 60, z = 14 - lottery() * 36, r = 0.05 + lottery() ** 3 * 0.34
  gravel.push(x, b.aquarium_height(x, z) + r * 0.25, z, r, lottery() * 6.3, i, 0, 0)
}
const rocks = []
for (const [k, l] of perShape.entries()) {
  rocks.push({ ...object(M.stone(k * 3.7 + 1, 72), buffer(new Float32Array(l)), 2), q: l.length / 8 })
  await breathe()
}
rocks.push({ ...object(M.stone(5.1, 10), buffer(new Float32Array(gravel)), 2), q: gravel.length / 8 })

const shapes = []
for (const f of [M.alga, M.branch, M.brain, M.fan, M.sponge, M.anemone]) { shapes.push(f()); await breathe() }
const plants = shapes.map((m, kind) => {
  const l = []
  for (let k = 0; k < N_PLANTS; k++) {
    const o = N_ROCKS * 4 + k * 6
    if (scn[o + 3] !== kind) continue
    const hue = scn[o + 5]
    // Sea fans mostly face the viewer; everything else rotates freely.
    const rot = kind === 3 ? (hue - 0.5) * 1.2 : hue * 40
    l.push(scn[o], scn[o + 1], scn[o + 2], scn[o + 4], hue, rot, kind, 0)
  }
  return { ...object(m, buffer(new Float32Array(l)), 2), q: l.length / 8 }
})
const shadows = new Float32Array(14 * 4)
for (let i = 0; i < 14; i++) shadows.set(scn.subarray(i * 4, i * 4 + 4), i * 4)

// ---------------------------------------------------------------- render targets
function texture(w, h, inner, format, kind, filterValue = gl.LINEAR, repeat = false, mips = false) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, kind, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filterValue)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterValue)
  const w_ = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w_); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w_)
  return t
}
function target(w, h) {
  const t = texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), f = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
  return { t, f, w, h }
}
const texCaustic = texture(384, 384, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, true, true)
const fbCaustic = gl.createFramebuffer()
gl.bindFramebuffer(gl.FRAMEBUFFER, fbCaustic); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texCaustic, 0)

let targets = null, cell = 1, scale = 1
function resizeAll() {
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr)
  if (screen.width !== W || screen.height !== H) { screen.width = W; screen.height = H; targets = null }
  cell = Math.max(3.5, dpr * 2.1)     // pitch of the Blood look's halftone, in screen pixels
  // The 3D scene does not need every pixel of a Retina display.
  const factor = Math.min(1, 1.5 / dpr) * scale
  const w = Math.ceil(W * factor), h = Math.ceil(H * factor)
  if (targets && targets.w === w && targets.h === h && targets.blood === mode.blood) return
  if (targets) targets.junk.forEach(x => x())
  const junk = []
  const store = a => { junk.push(() => { gl.deleteTexture(a.t); gl.deleteFramebuffer(a.f) }); return a }
  const samples = 4     // the same in both looks, so switching recompiles nothing on the GPU
  const msaa = gl.createFramebuffer(), rc = gl.createRenderbuffer(), rd = gl.createRenderbuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, msaa)
  gl.bindRenderbuffer(gl.RENDERBUFFER, rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc)
  gl.bindRenderbuffer(gl.RENDERBUFFER, rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rd)
  junk.push(() => { gl.deleteFramebuffer(msaa); gl.deleteRenderbuffer(rc); gl.deleteRenderbuffer(rd) })
  const half = (k) => store(target(Math.max(1, w >> k), Math.max(1, h >> k)))
  targets = { w, h, blood: mode.blood, junk, msaa, opaque: store(target(w, h)), scene: store(target(w, h)), rays: half(1), mips: [half(1), half(2), half(3), half(4)] }
}

// ================================================================ camera
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const sum = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const times = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => times(a, 1 / (Math.hypot(...a) || 1))
const lerp = (a, b, t) => a + (b - a) * t

const cam = { yaw: 0, pitch: 0.11, vy: 0, vp: 0, dist: 24.5, zoom: 1, target: [0, 6.2, 0], followed: -1, detour: [0, 0] }
// What can block the view: rocks, corals and kelp, each one as a ball.
const obstacles = []
for (let i = 0; i < N_ROCKS; i++) obstacles.push([scn[i * 4], scn[i * 4 + 1], scn[i * 4 + 2], scn[i * 4 + 3] * 1.05])
for (let k = 0; k < N_PLANTS; k++) {
  const o = N_ROCKS * 4 + k * 6, kind = scn[o + 3], esc = scn[o + 4]
  const tall = [2.2, 0.9, 0.3, 1.1, 0.6, 0.5][kind] * esc
  obstacles.push([scn[o], scn[o + 1] + tall, scn[o + 2], [1.0, 1.1, 0.8, 1.2, 0.8, 1.0][kind] * esc])
}
// How much of the line between the eye and the target goes through something.
function covered(from, to, ignore) {
  const d = sub(to, from), L = Math.hypot(...d), n = times(d, 1 / L)
  let note = 0
  const ball = (c, r) => {
    const v = sub(c, from), t = Math.min(Math.max(dot(v, n), 0), L - 1)
    const outside = Math.hypot(...sub(v, times(n, t)))
    if (outside < r) note += (r - outside) / r * (t < 4 ? 2 : 1)
  }
  for (const e of obstacles) ball(e, e[3])
  const all = f32(pFishes, N * STRIDE_LEN)
  for (let i = 0; i < N; i++) {
    const o = i * STRIDE_LEN, size = all[o + 8]
    if (i !== ignore && size > 1.25) ball([all[o], all[o + 1], all[o + 2]], size * 0.65)
  }
  return note
}
function chooseDetour(target, yaw, dist) {
  let best = cam.detour, smallest = 1e9
  const p = f32(pFishes + cam.followed * STRIDE_LEN * 4, STRIDE_LEN), heading = unit([p[3], p[4], p[5]])
  for (const dy of [0, -0.35, 0.35, -0.7, 0.7, -1.1, 1.1]) for (const dp of [0, 0.18, 0.36]) {
    const a = yaw + dy, p = cam.pitch + dp
    const from = sum(target, times([Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)], dist))
    from[1] = Math.min(Math.max(from[1], 2.2), 13.2)
    // Prefers to stay where it is: only changes when it is worth it.
    // A fish reads better from the side than from the front or tail.
    const look = unit(sub(target, from)), ofTop = Math.abs(dot(look, heading))
    const note = covered(from, target, cam.followed) * 3 + Math.max(ofTop - (p[7] === 7 ? 0.25 : 0.55), 0) * (p[7] === 7 ? 7 : 4) + Math.abs(dy) * 0.5 + dp + Math.hypot(dy - cam.detour[0], dp - cam.detour[1]) * 0.9
    if (note < smallest) { smallest = note; best = [dy, dp] }
  }
  return best
}
let detourSoft = [0, 0], lookAgain = 0
let eye = [0, 8, 30], front = [0, 0, -1], right = [1, 0, 0], up = [0, 1, 0], vp = new Float32Array(16), tanF = 0.4
function refreshCamera(dt) {
  const asp = screen.width / screen.height
  const fov = 44 * Math.PI / 180
  tanF = Math.tan(fov / 2)
  if (!drag) { cam.yaw += cam.vy * dt; cam.pitch += cam.vp * dt }
  const k = Math.exp(-dt * 3); cam.vy *= k; cam.vp *= k
  // Elastic limits: the owner cannot end up outside the sea.
  for (const [q, lo, hi] of [["yaw", -0.62, 0.62], ["pitch", -0.1, 0.42]]) {
    if (cam[q] < lo) cam[q] = lerp(cam[q], lo, Math.min(1, dt * 9))
    if (cam[q] > hi) cam[q] = lerp(cam[q], hi, Math.min(1, dt * 9))
  }
  let wantTarget = [0, 6.2, 0]
  // On a narrow screen the camera backs up so the reef fits.
  let wantDist = Math.max(24.5, 36 / asp + 3) * cam.zoom
  let yaw = cam.yaw + Math.sin(time * 0.055) * 0.05
  if (cam.followed >= 0) {
    const p = f32(pFishes + cam.followed * STRIDE_LEN * 4, STRIDE_LEN)
    wantTarget = [p[0], p[1], p[2]]
    // The fish should fill a good part of the frame, be it a neon or the manta.
    // The manta is almost twice as wide as it is long: it needs more distance.
      wantDist = Math.max(3.8, p[8] * (p[7] === 7 ? 3.3 : 2.3) / Math.min(asp, 1.6) * 1.25) * cam.zoom
    if ((lookAgain -= dt) <= 0) { lookAgain = 0.3; cam.detour = chooseDetour(wantTarget, yaw, wantDist) }
  } else cam.detour = [0, 0]
  detourSoft = detourSoft.map((v, i) => lerp(v, cam.detour[i], Math.min(1, dt * 1.8)))
  yaw += detourSoft[0]
  const pitch = cam.pitch + detourSoft[1]
  const s = Math.min(1, dt * (cam.followed >= 0 ? 5 : 2))
  cam.target = cam.target.map((v, i) => lerp(v, wantTarget[i], s))
  cam.dist = lerp(cam.dist, wantDist, Math.min(1, dt * 2.2))
  eye = sum(cam.target, times([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], cam.dist))
  eye[1] = Math.min(Math.max(eye[1], 2.2), 13.2)
  front = unit(sub(cam.target, eye)); right = unit(cross(front, [0, 1, 0])); up = cross(right, front)
  const zn = 0.3, zf = 220, f = 1 / tanF
  const v = [
    right[0], up[0], -front[0], 0, right[1], up[1], -front[1], 0, right[2], up[2], -front[2], 0,
    -dot(right, eye), -dot(up, eye), dot(front, eye), 1]
  const pr = [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (zf + zn) / (zn - zf), -1, 0, 0, 2 * zf * zn / (zn - zf), 0]
  for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) { let q = 0; for (let k2 = 0; k2 < 4; k2++) q += pr[k2 * 4 + l] * v[c * 4 + k2]; vp[c * 4 + l] = q }
}
const radius = (x, y) => {
  const nx = x / innerWidth * 2 - 1, ny = 1 - y / innerHeight * 2
  return unit(sum(front, sum(times(right, nx * tanF * screen.width / screen.height), times(up, ny * tanF))))
}
function project(p) {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12], y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13], w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15]
  return w > 0 ? [(x / w + 1) / 2 * innerWidth, (1 - y / w) / 2 * innerHeight, w] : null
}

// ================================================================ interaction
const mode = { blood: false, night: false, attract: false }
let nightF = 0, time = 0, mouse = null, drag = null, wave = [0.5, 0.5, 99], pending = null, lastClick = null, plays = 0

const SHORT = ["Neon", "Anthias", "Tang", "Clownfish", "Angelfish", "Veiltail", "Shark", "Manta"]
const label = document.getElementById("name")
let pointed = -1, pointedUntil = 0
function showName(now) {
  if (mouse && !drag) {
    const i = fishAt(mouse[0], mouse[1], 1.7)
    if (i >= 0) { pointed = i; pointedUntil = now + 1400 }
  }
  const p = pointed >= 0 && now < pointedUntil && pointed !== cam.followed ? f32(pFishes + pointed * STRIDE_LEN * 4, STRIDE_LEN) : null
  const q = p && project([p[0], p[1] + p[8] * 0.45, p[2]])
  label.hidden = !q
  if (!q) return
  label.textContent = SHORT[p[7] | 0]
  label.style.transform = `translate(${q[0].toFixed(0)}px, ${(q[1] - 10).toFixed(0)}px) translate(-50%, -100%)`
}
const NAMES = ["one neon", "one anthias", "a tang", "a clownfish", "an angelfish", "a veiltail", "the shark", "the manta"]
const chip = document.getElementById("chip")
function follow(i) {
  cam.followed = i
  chip.hidden = i < 0
  if (i >= 0) document.getElementById("who").textContent = "Following " + NAMES[f32(pFishes + i * STRIDE_LEN * 4, STRIDE_LEN)[7] | 0]
}
function fishAt(x, y, slack = 1) {
  let best = -1, dist = slack
  const all = f32(pFishes, N * STRIDE_LEN)
  for (let i = 0; i < N; i++) {
    const o = i * STRIDE_LEN, q = project([all[o], all[o + 1], all[o + 2]])
    if (!q) continue
    // Touch radius proportional to the fish's size on screen; small ones take aim.
    const size = all[o + 8], reach = size < 1.2 ? 8 : size * innerHeight / (2 * tanF * q[2]) * 0.28
    const d = Math.hypot(q[0] - x, q[1] - y) / reach
    if (d < dist) { dist = d; best = i }
  }
  return best
}
// Where the click lands in the water: the camera-facing plane through the middle of the tank.
function inWater(x, y) {
  const d = radius(x, y)
  const t = dot(sub([0, 6.6, 2], eye), front) / dot(d, front)
  const p = sum(eye, times(d, t))
  return [Math.min(Math.max(p[0], -17), 17), Math.min(Math.max(p[1], 2), 13.4), Math.min(Math.max(p[2], -7), 8)]
}
function feed(x, y) {
  const p = inWater(x, y)
  b.aquarium_feed(pFood, FLAKES * 4, p[0], p[1], p[2], ++plays)
}
function strike(x, y) {
  const d = radius(x, y)
  const t = dot(sub([0, 6.6, 6], eye), front) / dot(d, front)
  const p = sum(eye, times(d, t))
  b.aquarium_fright(pFishes, N * STRIDE_LEN, p[0], p[1], p[2], 13, 17)
  wave = [x / innerWidth, 1 - y / innerHeight, 0]
}

const fingers = new Map()
screen.addEventListener("pointerdown", e => {
  screen.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId, [e.clientX, e.clientY])
  mouse = [e.clientX, e.clientY]
  drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, t: performance.now(), caliper: 0 }
})
screen.addEventListener("pointermove", e => {
  mouse = [e.clientX, e.clientY]
  if (!fingers.has(e.pointerId)) return
  fingers.set(e.pointerId, [e.clientX, e.clientY])
  if (fingers.size > 1) {
    const [a, c] = [...fingers.values()], d = Math.hypot(a[0] - c[0], a[1] - c[1])
    if (drag.caliper) cam.zoom = Math.min(1.25, Math.max(0.68, cam.zoom * drag.caliper / d))
    drag.caliper = d; drag.moved = true; return
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) drag.moved = true
  if (drag.moved) {
    const now = performance.now(), dt = Math.max((now - drag.t) / 1000, 0.008)
    cam.yaw -= dx * 0.0035; cam.pitch += dy * 0.0025
    cam.vy = -dx * 0.0035 / dt; cam.vp = dy * 0.0025 / dt
    drag.t = now
  }
  drag.x = e.clientX; drag.y = e.clientY
})
function loose(e) {
  const a = drag
  fingers.delete(e.pointerId)
  if (fingers.size) return
  drag = null
  if (e.pointerType === "touch") mouse = null
  if (!a || e.type === "pointercancel") return
  if (a.moved) { if (performance.now() - a.t > 80) cam.vy = cam.vp = 0; return }
  const now = performance.now(), x = e.clientX, y = e.clientY
  if (lastClick && now - lastClick.t < 320 && Math.hypot(x - lastClick.x, y - lastClick.y) < 30) {
    clearTimeout(pending); lastClick = null; strike(x, y); return
  }
  lastClick = { t: now, x, y }
  const i = fishAt(x, y)
  // Waits a moment: if a second click comes, it was a tap on the glass.
  pending = setTimeout(() => i >= 0 ? follow(i) : feed(x, y), 230)
}
screen.addEventListener("pointerup", loose)
screen.addEventListener("pointercancel", loose)
screen.addEventListener("pointerleave", () => { if (!drag) mouse = null })
screen.addEventListener("contextmenu", e => { e.preventDefault(); strike(e.clientX, e.clientY) })
screen.addEventListener("wheel", e => { e.preventDefault(); cam.zoom = Math.min(1.25, Math.max(0.68, cam.zoom * Math.exp(e.deltaY * 0.001))) }, { passive: false })

function choose(key, value) {
  mode[key] = value
  for (const x of document.querySelectorAll(`[data-key="${key}"]`)) x.setAttribute("aria-pressed", String((x.dataset.value === "1") === value))
  document.body.classList.toggle("blood", mode.blood)
}
for (const x of document.querySelectorAll("[data-key]")) x.addEventListener("click", () => choose(x.dataset.key, x.dataset.value === "1"))
document.getElementById("glass").addEventListener("click", () => strike(innerWidth / 2, innerHeight * 0.5))
document.getElementById("loose").addEventListener("click", () => follow(-1))
addEventListener("keydown", e => {
  if (e.key === "Escape") follow(-1)
  if (e.key === "b") choose("blood", !mode.blood)
  if (e.key === "n") choose("night", !mode.night)
})
for (const q of (location.hash.slice(1).split("&"))) { if (q === "blood") choose("blood", true); if (q === "night") choose("night", true) }

// ================================================================ simulation
const STEP = 1 / 60
let rest = 0
// During the hunt, when the scare spreads, time slows down for a moment.
let rhythm = 1, slowUntil = 0, alreadyBraked = false
const noticeHunt = document.getElementById("hunt")
function drama(now) {
  const hunt = b.aquarium_hunting(time) > 0.5
  if (!hunt) alreadyBraked = false
  else if (!alreadyBraked) {
    const all = f32(pFishes, N * STRIDE_LEN)
    let scares = 0
    for (let i = 0; i < N; i++) if (all[i * STRIDE_LEN + 10] > 0.6) scares++
    if (scares > 40) { alreadyBraked = true; slowUntil = now + 1700 }
  }
  rhythm += ((now < slowUntil ? 0.32 : 1) - rhythm) * 0.12
  noticeHunt.classList.toggle("on", hunt)
}
function simulate(dt, step = STEP) {
  rest = Math.min(rest + dt, step * 3)
  while (rest >= step - 1e-6) {
    rest -= step
    time += step
    const e = f32(pInp, 9)
    if (mouse && !(drag && drag.moved)) {
      e.set(eye, 0); e.set(radius(mouse[0], mouse[1]), 3); e[6] = mode.attract ? 2 : 1
    } else e[6] = 0
    e[7] = step; e[8] = time
    b.aquarium_step(pFishes, N * STRIDE_LEN, pGrid, BOXES + N, pFood, FLAKES * 4, pScn, SCENERY, pInp, 9)
    b.aquarium_bubbles(pBubbles, BUBBLES * 4, time, step)
  }
}
// The sea is born already in motion.
for (let i = 0; i < 240; i++) { simulate(STEP); if (i % 20 === 19) await breathe() }

// ================================================================ drawing
let texUnit = 0
function use(pr) {
  gl.useProgram(pr.p)
  const u = pr.u
  if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp)
  if (u.uCam) gl.uniform3fv(u.uCam, eye)
  if (u.uTime) gl.uniform1f(u.uTime, time)
  if (u.uNight) gl.uniform1f(u.uNight, nightF)
  if (u.uBlood) gl.uniform1f(u.uBlood, mode.blood ? 1 : 0)
  if (u.uCaustic) connect(u.uCaustic, texCaustic, 0)
  if (u.uTarget) {
    if (cam.followed >= 0) { const p = f32(pFishes + cam.followed * STRIDE_LEN * 4, STRIDE_LEN); gl.uniform4f(u.uTarget, p[0], p[1], p[2], p[8] * 0.8) }
    else gl.uniform4f(u.uTarget, 0, 0, 0, 0)
  }
  const ax = tanF * screen.width / screen.height
  if (u.uDir) gl.uniform3fv(u.uDir, front)
  const scaleBase = u.uDir ? ax : 1
  if (u.uRight) gl.uniform3fv(u.uRight, times(right, scaleBase))
  if (u.uUp) gl.uniform3fv(u.uUp, times(up, u.uDir ? tanF : 1))
  return u
}
function connect(loc, t, n) { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, n) }
const square = () => { gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3) }
function into(a) { gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.viewport(0, 0, a.w, a.h) }

// `stage` limits what goes in: the GPU prepares each program on first use, one per frame.
function draw(stage = 99) {
  const A = targets, { w, h } = A
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
  // 1. the caustics texture for this instant
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbCaustic); gl.viewport(0, 0, 384, 384)
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null)
  use(P.caustic); square()
  gl.bindTexture(gl.TEXTURE_2D, texCaustic); gl.generateMipmap(gl.TEXTURE_2D)

  // 2. the solid scene, with MSAA
  gl.bindFramebuffer(gl.FRAMEBUFFER, A.msaa); gl.viewport(0, 0, w, h)
  gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT)
  use(P.background); square()
  if (stage < 1) return
  gl.enable(gl.DEPTH_TEST)
  use(P.sup); gl.bindVertexArray(surface.gap); gl.drawElements(gl.TRIANGLES, surface.n, gl.UNSIGNED_INT, 0)
  if (stage < 2) return
  let u = use(P.sand); gl.uniform4fv(u.uShadow, shadows); gl.bindVertexArray(sand.gap); gl.drawElements(gl.TRIANGLES, sand.n, gl.UNSIGNED_INT, 0)
  if (stage < 3) return
  use(P.rock)
  for (const r of rocks) { gl.bindVertexArray(r.gap); gl.drawElementsInstanced(gl.TRIANGLES, r.n, gl.UNSIGNED_INT, 0, r.q) }
  if (stage < 4) return
  use(P.plant)
  for (const r of plants) if (r.q) { gl.bindVertexArray(r.gap); gl.drawElementsInstanced(gl.TRIANGLES, r.n, gl.UNSIGNED_INT, 0, r.q) }
  if (stage < 5) return
  use(P.food); gl.bindVertexArray(foodObj.gap); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, FLAKES)

  if (stage < 6) return
  // opaque bodies first, translucent fins after
  u = use(P.fish)
  const drawFishes = (solid) => fishes.forEach((o, e) => {
    const [ini] = bands[e]
    gl.uniform1f(u.uFollowed, cam.followed >= ini && cam.followed < ini + o.q ? cam.followed - ini : -9)
    gl.bindVertexArray(o.gap)
    const n = solid ? o.solid : o.n - o.solid
    if (n) gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_INT, solid ? 0 : o.solid * 4, o.q)
  })
  drawFishes(true)
  // Alpha stores the distance: blending only touches the color.
  if (!mode.blood) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE) }
  drawFishes(false)
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)

  if (stage < 7) return
  // 3. resolves and draws what is transparent, looking at the finished scene
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, A.msaa)
  for (const d of [A.opaque, A.scene]) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST) }
  into(A.scene)
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
  u = use(P.bubble); connect(u.uScene, A.opaque.t, 1); gl.uniform2f(u.uSize, w, h)
  gl.bindVertexArray(bubbleObj.gap); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, BUBBLES)
  gl.blendFuncSeparate(mode.blood ? gl.SRC_ALPHA : gl.ONE, mode.blood ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE, gl.ZERO, gl.ONE)
  u = use(P.dust); connect(u.uScene, A.opaque.t, 1); gl.uniform2f(u.uSize, w, h)
  gl.bindVertexArray(null); gl.drawArrays(gl.POINTS, 0, mode.blood ? 320 : 2600)
  gl.disable(gl.BLEND)

  if (stage < 8) return
  // 4. light shafts (half resolution) and the blur pyramid
  into(A.rays); u = use(P.rays); connect(u.uScene, A.scene.t, 1); square()
  let source = A.scene
  u = use(P.down)
  for (const m of A.mips) { into(m); connect(u.uTex, source.t, 1); gl.uniform2f(u.uStep, 1 / source.w, 1 / source.h); square(); source = m }

  if (stage < 9) return
  // 5. final composition
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, screen.width, screen.height)
  u = use(P.final)
  connect(u.uScene, A.scene.t, 1); connect(u.uRays, A.rays.t, 2)
  A.mips.forEach((m, i) => connect(u["uB" + (i + 1)], m.t, 3 + i))
  gl.uniform1f(u.uFocus, cam.dist); gl.uniform1f(u.uCell, cell)
  gl.uniform4f(u.uWave, wave[0], wave[1], wave[2], screen.width / screen.height)
  square()
}

let before = 0, slow = 0, counted = 0
function frame(t) {
  requestAnimationFrame(frame)
  if (document.hidden) { before = 0; return }
  const dt = before ? Math.min((t - before) / 1000, 0.05) : STEP
  before = t
  resizeAll()
  drama(t)
  nightF += ((mode.night ? 1 : 0) - nightF) * Math.min(1, dt * 2.5)
  refreshCamera(dt)
  simulate(dt * rhythm, STEP * rhythm)
  wave[2] += dt
  gl.bindBuffer(gl.ARRAY_BUFFER, bufFishes); gl.bufferSubData(gl.ARRAY_BUFFER, 0, f32(pFishes, N * STRIDE_LEN))
  gl.bindBuffer(gl.ARRAY_BUFFER, bufFood); gl.bufferSubData(gl.ARRAY_BUFFER, 0, f32(pFood, FLAKES * 4))
  gl.bindBuffer(gl.ARRAY_BUFFER, bufBubbles); gl.bufferSubData(gl.ARRAY_BUFFER, 0, f32(pBubbles, BUBBLES * 4))
  draw()
  showName(t)
  // If the machine cannot keep up, draws the scene a little smaller.
  counted++; if (dt > 0.022) slow++
  if (counted >= 90) { if (slow > 45 && scale > 0.6) scale -= 0.12; counted = slow = 0 }
}
document.getElementById("count").textContent = `${N} fish simulated in Blood, ${(size / 1024).toFixed(0)} KB of WebAssembly`
// For the capture scripts.
window.__aquarium = { jump: s => { time = s }, hour: () => time, cam, mode, follow, project, fish: i => Array.from(f32(pFishes + i * STRIDE_LEN * 4, STRIDE_LEN)), bands }
resizeAll()
refreshCamera(STEP)
for (const [buf, p, n] of [[bufFishes, pFishes, N * STRIDE_LEN], [bufFood, pFood, FLAKES * 4], [bufBubbles, pBubbles, BUBBLES * 4]]) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, f32(p, n))
}
// Only moves to the next stage once the GPU finished the previous one: if compilations
// pile up in the queue, the browser stalls a whole frame waiting.
for (let stage = 0; stage <= 9; stage++) {
  draw(stage)
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  do await breathe(); while (gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED)
  gl.deleteSync(mark)
  await breathe()
}
document.body.classList.add("ready")
requestAnimationFrame(frame)
