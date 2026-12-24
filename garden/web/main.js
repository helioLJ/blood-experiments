// JS only connects the dots: asks Blood for one step of the world and hands the grid to the GPU.
import { load } from "../../tools/blood.js"
import common from "./common.glsl"
import screenVert from "./screen.vert"
import worldFrag from "./world.frag"
import piecesVert from "./pieces.vert"
import piecesFrag from "./pieces.frag"
import lightsVert from "./lights.vert"
import lightsFrag from "./lights.frag"
import posFrag from "./pos.frag"
import sparkVert from "./spark.vert"
import sparkFrag from "./spark.frag"
import blazeFrag from "./blaze.frag"
import { discoveries } from "./discoveries.js"

const { b, alloc, u8, f32, size } = load()
const $ = id => document.getElementById(id)
const screen = $("screen")
const gl = screen.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" })
if (!gl) { document.querySelector("header p").textContent = "This browser does not support WebGL2."; throw Error("no WebGL2") }

// ---- World memory (owned by JS, written by Blood) ----
const NODES = b.garden_root(0), MAX_PIECES = 5400, SLOTS = 70, SPARKS = 2200
let W, H, N, ptr = {}
{
  const aspect = innerWidth / Math.max(innerHeight, 1)
  // In portrait the world is wider than the screen: the framing shows the lake and the flowers.
  const upright = aspect < 0.9
  H = upright ? 560 : Math.round(Math.min(520, Math.max(280, Math.sqrt(205000 / aspect))))
  W = upright ? 360 : Math.round(Math.min(820, H * aspect))
  N = W * H
  ptr = { g: alloc(N * 4), p: alloc(NODES * 4), s: alloc(48), o: alloc(MAX_PIECES * 48), l: alloc(N * 2), r: alloc(N >> 3), v: alloc(SLOTS * 16), c: alloc(N * 2), cr: alloc(N * 2), f: alloc(SPARKS * 24), q: alloc(N >> 2) }
}
const LEVEL = Math.floor(H * 0.775)
let worldN = 0
function compose() {
  b.garden_compose(ptr.g, N * 4, ptr.p, NODES, ptr.s, 12, W, H, 2026 + worldN++ * 7919)
  f32(ptr.v, SLOTS * 4).fill(0)
  f32(ptr.f, SPARKS * 6).fill(0)
  u8(ptr.q, N >> 2).fill(0)
}
compose()

// ---- WebGL ----
function program(vs, fs) {
  const p = gl.createProgram()
  for (const [kind, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(kind)
    const body = src.startsWith("#version") ? src : "#version 300 es\nprecision highp float;\nprecision highp int;\n" + common + src
    gl.shaderSource(s, body); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
  const u = {}
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name
    u[name] = gl.getUniformLocation(p, name)
  }
  return { p, u }
}
const world = program(screenVert, worldFrag), pieces = program(piecesVert, piecesFrag)
const lights = program(lightsVert, lightsFrag), pos = program(screenVert, posFrag)
const spark = program(sparkVert, sparkFrag), blaze = program(screenVert, blazeFrag)

function texture(unit, inner, format, kind, w, h, filterValue) {
  const t = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, kind, null)
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filterValue], [gl.TEXTURE_MAG_FILTER, filterValue], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  return t
}
gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
texture(0, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, W, H, gl.NEAREST)
texture(1, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, W, H, gl.NEAREST)
texture(2, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, W, H, gl.LINEAR)
texture(5, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, W, H, gl.LINEAR)
texture(6, gl.R8, gl.RED, gl.UNSIGNED_BYTE, W, H, gl.LINEAR)
texture(7, gl.R8, gl.RED, gl.UNSIGNED_BYTE, W >> 1, H >> 1, gl.LINEAR)
function rise(unit, format, data) {
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, format, gl.UNSIGNED_BYTE, data)
}

function instances(buffer, sizes, divisor) {
  const gap = gl.createVertexArray(); gl.bindVertexArray(gap)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  const step = sizes * 16
  for (let i = 0; i < sizes; i++) {
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, step, i * 16); gl.vertexAttribDivisor(i, divisor)
  }
  gl.bindVertexArray(null)
  return gap
}
const bufPieces = gl.createBuffer(), bufLights = gl.createBuffer()
const bufSparks = gl.createBuffer(), gapSparks = gl.createVertexArray()
gl.bindVertexArray(gapSparks); gl.bindBuffer(gl.ARRAY_BUFFER, bufSparks)
for (const [i, n, shift] of [[0, 4, 0], [1, 2, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 24, shift); gl.vertexAttribDivisor(i, 1) }
gl.bindVertexArray(null)
const gapPieces = instances(bufPieces, 3, 1), gapLights = instances(bufLights, 1, 0), gapEmpty = gl.createVertexArray()

// Targets for the scene and the glow.
let scene, middle, other, VW, VH, esc, offX, offY
function target(w, h) {
  const t = texture(3, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, w, h, gl.LINEAR)
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
  return { f, t, w, h }
}
function adjust() {
  const dpr = Math.min(devicePixelRatio || 1, 2)
  // On Retina displays it draws at full resolution (capped at 2x) to stay crisp.
  const d = dpr
  VW = Math.max(1, Math.round(innerWidth * d)); VH = Math.max(1, Math.round(innerHeight * d))
  screen.width = VW; screen.height = VH
  // Covers the screen, anchored at the bottom where the ground is.
  esc = Math.max(VW / W, VH / H); offX = (VW - W * esc) / 2; offY = VH - H * esc
  if (innerWidth / innerHeight < 0.9) {
    // Lake and flowers in frame, with the ground raised so the bar does not cover the lake.
    offX = Math.min(0, Math.max(VW - W * esc, VW / 2 - W * 0.60 * esc))
    offY -= (document.querySelector("nav").offsetHeight - 40) * d
  }
  for (const a of [scene, middle, other]) if (a) { gl.deleteFramebuffer(a.f); gl.deleteTexture(a.t) }
  scene = target(VW, VH); middle = target(VW >> 2 || 1, VH >> 2 || 1); other = target(VW >> 2 || 1, VH >> 2 || 1)
}
adjust()
addEventListener("resize", adjust)

// ---- Controls ----
let material = 4, rain = false, run = true, hour = 14, hand = null, over = null
const radius = () => +$("brush").value
const choose = m => { material = m; for (const x of $("tools").children) x.setAttribute("aria-pressed", +x.dataset.m === m) }
for (const x of $("tools").children) x.onclick = () => choose(+x.dataset.m)
$("rain").onclick = () => { rain = !rain; $("rain").setAttribute("aria-pressed", rain) }
$("run").onclick = () => { run = !run; $("run").setAttribute("aria-pressed", run) }
$("fresh").onclick = () => { compose(); guide.reset() }
$("hour").oninput = e => { hour = +e.target.value; run = false; $("run").setAttribute("aria-pressed", false) }
addEventListener("keydown", e => {
  const m = [2, 4, 5, 7, 1, 0][+e.key - 1]
  if (m !== undefined) choose(m)
  if (e.key === "[") $("brush").value = radius() - 2
  if (e.key === "]") $("brush").value = radius() + 2
})
screen.addEventListener("wheel", e => { e.preventDefault(); $("brush").value = radius() - Math.sign(e.deltaY) }, { passive: false })

const cell = e => {
  const r = screen.getBoundingClientRect()
  return [((e.clientX - r.left) / r.width * VW - offX) / esc, ((e.clientY - r.top) / r.height * VH - offY) / esc]
}
const paint = (x, y) => guide.painted(material) || b.garden_paint(ptr.g, N * 4, ptr.s, 12, W, H, Math.floor(x), Math.floor(y), radius(), material)
screen.onpointerdown = e => { screen.setPointerCapture(e.pointerId); hand = over = cell(e); paint(...hand) }
screen.onpointerup = screen.onpointercancel = e => { hand = null; if (e.pointerType === "touch") over = null }
screen.onpointerleave = () => { if (!hand) over = null }

// Caption for what is under the mouse: Blood looks at the grid, the page only translates.
const FLOWERS = ["Daisy", "Sunflower", "Tulip", "Lavender", "Poppy", "Bellflower"]
const CAPTION = {
  1: "Stone: nothing gets through, nothing burns", 2: "Dry soil: seeds will not sprout", 20: "Moist soil: good for sowing", 21: "Soaked soil",
  3: "Soil fertilized by ash: plants grow taller", 4: "Water: flows, soaks in and puts out fire", 5: "Seed: only sprouts in moist soil",
  7: "Fire: spreads through grass and plants", 8: "Smoke", 9: "Ash: becomes compost when it touches soil", 10: "Glowing charcoal: soon turns to ash",
  90: "Grass: burns easily", 91: "Water lily: floats on the lake",
}
let mouse = null
addEventListener("pointermove", e => { mouse = e.target === screen && e.pointerType === "mouse" ? [e.clientX, e.clientY] : null; if (!mouse) $("caption").hidden = true })
function caption() {
  const el = $("caption")
  if (!mouse || hand) return void (el.hidden = true)
  const [x, y] = cell({ clientX: mouse[0], clientY: mouse[1] })
  const k = x < 0 || y < 0 ? 0 : b.garden_look(ptr.g, N * 4, ptr.p, NODES, W, H, Math.floor(x), Math.floor(y))
  const text = k >= 110 ? `${FLOWERS[k - 110]} crescendo` : k >= 100 ? `${FLOWERS[k - 100]}: drinks water from the soil` : CAPTION[k]
  el.hidden = !text
  if (!text) return
  el.textContent = text
  el.style.transform = `translate(${Math.min(mouse[0] + 18, innerWidth - el.offsetWidth - 8)}px, ${mouse[1] + 20}px)`
}

const guide = discoveries({
  el: $("guide"),
  counter: i => new Uint32Array(b.memory.buffer, ptr.s, 12)[i],
  lakeFull: () => b.garden_look(ptr.g, N * 4, ptr.p, NODES, W, H, Math.floor(W * 0.69), LEVEL + 1) === 4,
  raining: () => rain,
  night: () => hour > 20 || hour < 4.5,
})
screen.onpointermove = e => {
  over = cell(e)
  if (!hand) return
  const [x0, y0] = hand, [x, y] = over, n = Math.ceil(Math.hypot(x - x0, y - y0) / Math.max(radius() * 0.6, 1))
  for (let i = 1; i <= n; i++) paint(x0 + (x - x0) * i / n, y0 + (y - y0) * i / n)
  hand = over
}

// ---- The loop ----
let cloudy = 0, before = 0, leftover = 0, time = 0, frames = 0, average = 0, nPieces = 0
function step() {
  if (hand) paint(...hand)
  b.garden_weather(ptr.g, N * 4, ptr.p, NODES, ptr.s, 12, W, H, rain ? 1 : 0)
  b.garden_step(ptr.g, N * 4, ptr.p, NODES, ptr.s, 12, W, H, hour > 7 && hour < 18 ? 1 : 0)
  b.garden_grow(ptr.g, N * 4, ptr.p, NODES, ptr.s, 12, W, H)
  b.garden_fireflies(ptr.g, N * 4, ptr.v, SLOTS * 4, ptr.s, 12, W, H)
  b.garden_heat(ptr.g, N * 4, ptr.q, N >> 2, ptr.s, 12, W, H)
  b.garden_particles(ptr.g, N * 4, ptr.f, SPARKS * 6, ptr.s, 12, W, H)
}
function uniformLocs(p, t) {
  const u = p.u
  gl.useProgram(p.p)
  gl.uniform2f(u.uGrid, W, H); gl.uniform2f(u.uScreen, VW, VH); gl.uniform2f(u.uOff, offX, offY)
  gl.uniform1f(u.uEsc, esc); gl.uniform1f(u.uT, t); gl.uniform1f(u.uHour, hour)
  gl.uniform1i(u.uCellId, 0); gl.uniform1i(u.uAux, 1); gl.uniform1i(u.uLight, 2); gl.uniform1i(u.uField, 5); gl.uniform1i(u.uMoss, 6); gl.uniform1f(u.uLevel, LEVEL + 4)
}
function strideLen(destination, img, mode, dx = 0, dy = 0) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, destination?.f ?? null)
  const w = destination?.w ?? VW, h = destination?.h ?? VH
  gl.viewport(0, 0, w, h)
  gl.useProgram(pos.p)
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, img.t)
  gl.uniform1i(pos.u.uImg, 3); gl.uniform1i(pos.u.uBloom, 4); gl.uniform1i(pos.u.uMode, mode)
  gl.uniform2f(pos.u.uSize, w, h); gl.uniform2f(pos.u.uDir, dx / w, dy / h)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}
function draw(t) {
  if (frames % 2 === 0) b.garden_light(ptr.g, N * 4, W, H, ptr.l, N * 2, ptr.r, N >> 3)
  nPieces = b.garden_pieces(ptr.p, NODES, ptr.o, MAX_PIECES * 12)
  b.garden_fields(ptr.g, N * 4, W, H, ptr.c, N * 2, ptr.cr, N * 2)
  rise(5, gl.RG, u8(ptr.c, N * 2)); rise(6, gl.RED, u8(ptr.g + N * 3, N))
  rise(0, gl.RED_INTEGER, u8(ptr.g, N)); rise(1, gl.RED_INTEGER, u8(ptr.g + N, N)); rise(2, gl.RG, u8(ptr.l, N * 2))

  for (const i of [3, 4]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null) }
  gl.bindFramebuffer(gl.FRAMEBUFFER, scene.f); gl.viewport(0, 0, VW, VH)
  gl.disable(gl.BLEND)
  uniformLocs(world, t)
  cloudy += ((rain ? 1 : 0) - cloudy) * 0.03
  gl.uniform1f(world.u.uCloudy, cloudy)
  const targetBrush = over ? [over[0], over[1], radius() + 0.5] : [0, 0, 0]
  gl.uniform3f(world.u.uBrush, ...targetBrush)
  gl.bindVertexArray(gapEmpty); gl.drawArrays(gl.TRIANGLES, 0, 3)

  gl.enable(gl.BLEND)
  // Color blends normally; the alpha channel (glow) is only covered by the plant in front.
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA)
  uniformLocs(pieces, t)
  gl.bindVertexArray(gapPieces)
  gl.bindBuffer(gl.ARRAY_BUFFER, bufPieces); gl.bufferData(gl.ARRAY_BUFFER, f32(ptr.o, nPieces * 12), gl.STREAM_DRAW)
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nPieces)

  // Embers, smoke and splashes.
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  uniformLocs(spark, t)
  gl.bindVertexArray(gapSparks)
  gl.bindBuffer(gl.ARRAY_BUFFER, bufSparks); gl.bufferData(gl.ARRAY_BUFFER, f32(ptr.f, SPARKS * 6), gl.STREAM_DRAW)
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SPARKS)

  // The blaze goes over everything, even smoke. Little glow leaks by day, so it does not turn white.
  gl.activeTexture(gl.TEXTURE7)
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W >> 1, H >> 1, gl.RED, gl.UNSIGNED_BYTE, u8(ptr.q, (W >> 1) * (H >> 1)))
  gl.blendColor(0, 0, 0, hour > 6.5 && hour < 18.5 ? 0.08 : 0.45)
  gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.CONSTANT_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  uniformLocs(blaze, t)
  gl.uniform1i(blaze.u.uHeat, 7)
  gl.bindVertexArray(gapEmpty); gl.drawArrays(gl.TRIANGLES, 0, 3)

  // Fireflies: they add light.
  const v = f32(ptr.v, SLOTS * 4), points = new Float32Array(SLOTS * 4)
  for (let i = 0; i < SLOTS; i++) points.set([v[i * 4], v[i * 4 + 1], i * 0.618, 0], i * 4)
  // Butterflies cover the background; fireflies (with low alpha at the edges) mostly just add.
  gl.blendFunc(gl.ONE, hour > 6.5 && hour < 18.5 ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE)
  uniformLocs(lights, t)
  gl.uniform1f(lights.u.uCloudy, cloudy)
  gl.bindVertexArray(gapLights)
  gl.bindBuffer(gl.ARRAY_BUFFER, bufLights); gl.bufferData(gl.ARRAY_BUFFER, points, gl.STREAM_DRAW)
  gl.drawArrays(gl.POINTS, 0, SLOTS)

  gl.disable(gl.BLEND); gl.bindVertexArray(gapEmpty)
  strideLen(middle, scene, 0)
  for (const r of [1, 2]) { strideLen(other, middle, 1, r, 0); strideLen(middle, other, 1, 0, r) }
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, middle.t)
  strideLen(null, scene, 2)
}

function frame(now) {
  requestAnimationFrame(frame)
  if (document.hidden) { before = 0; return }
  const dt = before ? Math.min((now - before) / 1000, 0.1) : 1 / 60
  before = now; time += dt; frames++
  // A cycle lasts 4 minutes: 3 of day and only 1 of night.
  if (run) { hour = (hour + dt * (hour >= 6 && hour < 19 ? 13 / 180 : 11 / 60)) % 24; $("hour").value = hour }
  $("clock").textContent = `${String(Math.floor(hour)).padStart(2, "0")}:${String(Math.floor(hour % 1 * 6)).padStart(1, "0")}0`
  // 60 steps per second, whether the screen runs at 60 or 120 Hz.
  leftover = Math.min(leftover + dt * 60, 2)
  const t0 = performance.now()
  let n = 0
  while (leftover >= 0.75) { step(); leftover -= 1; n++ }
  if (n) average = average * 0.95 + (performance.now() - t0) / n * 0.05
  draw(time)
  guide.frame(dt)
  if (frames % 6 === 0) caption()
  if (frames % 30 === 0) $("info").textContent = `Blood: ${average.toFixed(1)} ms per step · ${(N / 1000).toFixed(0)} thousand cells · ${(size / 1024).toFixed(0)} KB`
}
requestAnimationFrame(frame)
