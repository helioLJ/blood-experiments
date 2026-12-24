// The glue: mouse, touch, keyboard and sound on one side; Blood in a worker and WebGL2 on the other.
import { createDrawing } from "./drawing.js"
import engine from "./physics.js" with { type: "text" }
/* global __WASM__ */

const $ = id => document.getElementById(id)
const screen = $("screen"), ring = $("ring")
let drawing
try { drawing = createDrawing(screen) } catch (e) { $("phrase").textContent = e.message; throw e }

// ---------- The engine ----------
const wasm = Uint8Array.from(atob(__WASM__), c => c.charCodeAt(0))
let worker
try { worker = new Worker(URL.createObjectURL(new Blob([engine], { type: "text/javascript" }))) }
catch {
  // Browser without workers on file://: the same engine runs here, through the same door.
  const inside = { postMessage: data => queueMicrotask(() => worker.onmessage({ data })) }
  new Function("self", engine)(inside)
  worker = { postMessage: data => queueMicrotask(() => inside.onmessage({ data })) }
}
const post = (t, o = {}, carry) => worker.postMessage({ t, ...o }, carry)

// ---------- Scenes, tools, palettes ----------
const SCENES = [
  { id: 0, name: "Free", phrase: "Drag to paint with light. Double-click to explode.", palette: 0, tool: 0 },
  { id: 1, name: "Bonfire", phrase: "Blow on the embers with wind, put them out with water or ice.", palette: 1, tool: 1 },
  { id: 2, name: "Ink in water", phrase: "Each drop becomes a ring. Drag to mix the colors.", palette: 4, tool: 0 },
  { id: 3, name: "Wake", phrase: "The wind goes around the cylinder and sheds whirls. Draw walls in its path.", palette: 2, tool: 10 },
  { id: 4, name: "Kaleidoscope", phrase: "Each stroke becomes twelve. Drag slowly and watch the flower open.", palette: 6, tool: 0 },
  { id: 5, name: "Galaxy", phrase: "Hold the mouse: it becomes a body that pulls gas and stars.", palette: 7, tool: 0 },
  { id: 6, name: "Blood", phrase: "Hold to pull, whip to throw, click to splash.", palette: 5, tool: 0 },
]
const ico = d => `<svg viewBox="0 0 24 24">${d}</svg>`
// [code in Blood, name, what it does, drawing]. The order is the bar's.
const TOOLS = [
  [0, "Ink", "Drag to paint and push at the same time.", '<path d="M12 3c3 4 6 7.2 6 10.6a6 6 0 0 1-12 0C6 10.2 9 7 12 3Z"/>'],
  [1, "Wind", "Blows without painting. The right mouse button does the same.", '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/>'],
  [6, "Fire", "Heat that rises, gives off smoke and lights the oil.", '<path d="M12 3c1 4 6 5.5 6 11a6 6 0 0 1-12 0c0-2.500 1.2-4 2.500-5 .3 2 1.200 2.800 2 3C10 9 10.500 6 12 3Z"/>'],
  [10, "Water", "Falls, puts out the fire and raises steam.", '<path d="M3 7c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M3 19c3-3 6 3 9 0s6 3 9 0"/>'],
  [7, "Ice", "Cold mist that turns to steam when it meets fire.", '<path d="M12 2v20M3.300 7l17.400 10M20.700 7 3.300 17M9 3.500 12 6l3-2.500M9 20.500 12 18l3 2.500"/>'],
  [11, "Oil", "Flammable ink: draw a fuse and touch it with fire.", '<path d="M8 3h8M10 3v4l-4 5v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-8l-4-5V3M9 16c1-2 5-2 6 0"/>'],
  [2, "Clockwise", "Creates a clockwise whirl.", '<path d="M20 12a8 8 0 1 1-2.600-5.900M20 3v4h-4"/><path d="M15 12a3 3 0 1 1-3-3"/>'],
  [3, "Counter", "Creates a counterclockwise whirl.", '<path d="M4 12a8 8 0 1 0 2.600-5.900M4 3v4h4"/><path d="M9 12a3 3 0 1 0 3-3"/>'],
  [4, "Magnet", "Sucks the fluid toward your finger.", '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4ZM6 8h4M14 8h4"/>'],
  [5, "Repel", "Opens a hole by pushing everything out.", '<circle cx="12" cy="12" r="2.500"/><path d="M12 6V2M12 22v-4M6 12H2M22 12h-4M7.500 7.500 5 5M19 19l-2.500-2.500M7.500 16.500 5 19M19 5l-2.500 2.500"/>'],
  [8, "Wall", "Draw obstacles for the fluid to go around.", '<path d="M3 5h18v14H3ZM3 12h18M9 5v7M15 12v7"/>'],
  [9, "Erase", "Clears ink and walls wherever it passes.", '<path d="m7 20-4-4L14 5l6 6-9 9ZM9 10l6 6M11 20h10"/>'],
]
const SOURCES = [
  [1, "Emitter", "Pours ink nonstop; the small ball aims it.", '<circle cx="7" cy="12" r="3"/><path d="M13 8l7-3M13 12h8M13 16l7 3"/>'],
  [2, "Fan", "Blows in one direction; the little ball points the way.", '<circle cx="12" cy="12" r="2"/><path d="M12 10c-1-7 6-8 5-3-.5 2-3 3-5 3M14 12c7-1 8 6 3 5-2-.5-3-3-3-5M12 14c1 7-6 8-5 3 .5-2 3-3 5-3M10 12c-7 1-8-6-3-5 2 .5 3 3 3 5"/>'],
  [3, "Drain", "Swallows whatever gets close.", '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>'],
  [4, "Vortex", "A whirl that never stops.", '<path d="M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-4 6 6 0 1 1-6 6"/>'],
  [5, "Flame", "A lit candle wherever you want.", '<path d="M12 4c3 4 4 5 4 8a4 4 0 0 1-8 0c0-3 1-4 4-8ZM8 20h8"/>'],
]
const TOYS = [
  [1, "Ball", "Floats, bounces and pushes. Throw it with the mouse.", '<circle cx="12" cy="12" r="9"/><path d="M12 3c-4 4-4 14 0 18M12 3c4 4 4 14 0 18M3 12h18"/>'],
  [2, "Leaf", "Light: spins in any whirl.", '<path d="M5 19C4 9 11 4 20 4c0 10-6 16-15 15ZM5 19 15 9"/>'],
  [3, "Boat", "Sails the current and stands up again.", '<path d="M3 15h18l-3 5H6ZM12 3v10M12 4l7 9h-7M12 6l-5 7h5"/>'],
]
const PALETTES = [
  ["Aurora", ["#ff2a6d", "#ff8a1e", "#38e07b", "#19c8ff", "#7b4dff"]],
  ["Ember", ["#ff3d00", "#ff9d00", "#ffd34d", "#ff1f4b"]],
  ["Ocean", ["#0a6cff", "#00d9c0", "#5ee7ff", "#3b37d6"]],
  ["Neon", ["#ff00c8", "#00f0ff", "#b4ff00", "#8b00ff"]],
  ["Opal", ["#1c4fd8", "#d81e5b", "#0d8f7a", "#e07a10", "#5a2a9e"]],
  ["Crimson", ["#e8102e", "#8c001a", "#ff4d5e", "#c4001f"]],
  ["Stained glass", ["#ff2d55", "#ffc400", "#00e5a0", "#1e90ff", "#b14cff", "#ff6b00"]],
  ["Nebula", ["#8a5cff", "#2f7dff", "#ff5fa8", "#32d6e0"]],
]
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)

// ---------- State ----------
let scene = 0, tool = 0, palette = 0, paused = false, mirror = false, radius = 11
let W = 0, H = 0, clock = 0, saveImage = false, hidden = false, ms = 0, frames = 0
let budget = matchMedia("(pointer: coarse)").matches ? 60000 : 100000
let tFrame = 0, hz = 16.7, waves = [], sources = new Float32Array(256), objects = new Float32Array(128), hadHands = false
const hands = new Map()
const cut = () => scene === 3 ? 10 : 0
const visX = () => W - 2 - cut()

function notice(text) {
  const a = $("notice"); a.textContent = text; a.classList.add("ve")
  clearTimeout(notice.t); notice.t = setTimeout(() => a.classList.remove("ve"), 2600)
}

// ---------- Grid and scene ----------
function measureGrid() {
  const prop = innerWidth / innerHeight
  let h = Math.round(Math.sqrt(budget / prop))
  h = Math.max(96, Math.min(336, Math.round(h / 8) * 8))
  let w = Math.max(96, Math.round(h * prop / 8) * 8)
  if (scene === 3) w += 16
  while ((w + 2) * (h + 2) > 140_000) w -= 8
  return [w + 2, h + 2]
}
function assemble(freshScene = scene) {
  scene = freshScene
  ;[W, H] = measureGrid()
  sources.fill(0); objects.fill(0); waves = []; frames = 0
  $("sources").textContent = ""; $("toys").textContent = ""
  post("assemble", { W, H, scene })
  area()
}
function settings() {
  const a = { persist: +$("persist").value, grav: +$("grav").value, vort: +$("vort").value, visc: +$("visc").value, mirror }
  $("o-persist").textContent = a.persist + "%"; $("o-visc").textContent = a.visc + "%"; $("o-grav").textContent = a.grav; $("o-vort").textContent = a.vort + "%"
  $("o-brush").textContent = radius
  post("settings", { a })
}
function choosePalette(i) { palette = i; post("palette", { colors: PALETTES[i][1].map(hex) }); mark() }
function chooseScene(i) {
  const c = SCENES[i]
  scene = c.id; tool = c.tool
  if (tool === 10 && i === 3) tool = 8
  $("persist").value = 60; $("grav").value = 0; $("vort").value = 45; $("visc").value = 0
  choosePalette(c.palette)
  settings()
  assemble(c.id)
  $("phrase").textContent = c.phrase
  $("selector").value = c.id
  document.body.classList.toggle("bright", c.id === 2)
  mark()
}
function mark() {
  for (const [i, e] of [...$("scenes").children].entries()) e.classList.toggle("active", i === scene)
  for (const e of document.querySelectorAll("[data-f]")) e.classList.toggle("active", +e.dataset.f === tool)
  for (const [i, e] of [...$("palettes").children].entries()) e.classList.toggle("active", i === palette)
  for (const e of document.querySelectorAll('[data-a="pause"]')) e.textContent = paused ? "Resume" : "Pause"
  for (const e of document.querySelectorAll('[data-a="hit"]')) e.classList.toggle("active", !!sound)
  for (const e of document.querySelectorAll('[data-a="record"]')) {
    e.classList.toggle("recording", !!recording)
    e.textContent = recording ? "Stop and loop" : "Record gesture"
  }
  $("forget").hidden = !loops.length
  $("forget").textContent = `Erase loops (${loops.length})`
  $("mirror").classList.toggle("active", mirror)
}

// Where the bars cover the screen: toys only float in what is left.
function area() {
  const top = Math.max(...["scenes", "selector", "actions", "phrase"].map(id => $(id).getBoundingClientRect().bottom))
  const base = innerHeight - $("bar").getBoundingClientRect().top
  post("area", { top: (top + 8) / innerHeight, base: (base + 8) / innerHeight })
}

// ---------- Coordinates ----------
// Screen (0..1) -> grid cells. In the kaleidoscope, the touch is folded into the visible wedge.
function toGrid(nx, ny) {
  if (scene !== 4) return [0.5 + nx * visX(), 0.5 + ny * (H - 2)]
  const qx = (nx - 0.5) * visX(), qy = (ny - 0.5) * (H - 2), r = Math.hypot(qx, qy), s = Math.PI / 3
  let a = Math.atan2(qy, qx) + clock * 0.05
  a = ((a % s) + s) % s
  if (a > s / 2) a = s - a
  return [0.5 + (W - 2) / 2 + Math.cos(a) * r, 0.5 + (H - 2) / 2 + Math.sin(a) * r]
}
const toScreen = (gx, gy) => [(gx - 0.5) / visX() * innerWidth, (gy - 0.5) / (H - 2) * innerHeight]

// ---------- Pointers (several fingers at once) ----------
let lastClick = { t: 0, x: 0, y: 0 }, touchNum = 0
screen.addEventListener("pointerdown", e => {
  if (e.button > 2) return
  screen.setPointerCapture(e.pointerId)
  const n = [e.clientX / innerWidth, e.clientY / innerHeight], now = performance.now()
  const double = now - lastClick.t < 320 && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 36
  lastClick = { t: double ? 0 : now, x: e.clientX, y: e.clientY }
  // The right button is always wind: pushes without painting.
  hands.set(e.pointerId, { id: `m${++touchNum}`, n, f: e.button === 2 ? 1 : tool, beginning: now, x0: e.clientX, y0: e.clientY })
  if (double) { const [x, y] = toGrid(...n); post("explode", { x, y, force: 1.9 }) }
  if (recording && !recording.beginning) recording.beginning = now
  $("settings").hidden = $("release").hidden = true
  document.body.classList.remove("more")
})
screen.addEventListener("pointermove", e => {
  ring.style.left = e.clientX + "px"; ring.style.top = e.clientY + "px"; ring.hidden = e.pointerType === "touch"
  const m = hands.get(e.pointerId)
  if (m) m.n = [e.clientX / innerWidth, e.clientY / innerHeight]
  if (m && Math.hypot(e.clientX - m.x0, e.clientY - m.y0) > 40) document.body.classList.add("faded")
  else if (!m) wake()
})
function loose(e) {
  const m = hands.get(e.pointerId)
  if (!m) return
  // In the Blood scene, a quick still tap splashes.
  if (scene === 6 && m.f === 0 && performance.now() - m.beginning < 220 && Math.hypot(e.clientX - m.x0, e.clientY - m.y0) < 12) {
    const [x, y] = toGrid(...m.n)
    post("splash", { x, y, force: 0.6 })
  }
  // The last stretch of the stroke still has to reach the engine.
  sendHands(performance.now())
  hands.delete(e.pointerId)
  if (!hands.size) wake()
}
screen.addEventListener("pointerup", loose)
screen.addEventListener("pointercancel", loose)
screen.addEventListener("contextmenu", e => e.preventDefault())
screen.addEventListener("pointerleave", () => { ring.hidden = true })
screen.addEventListener("wheel", e => { e.preventDefault(); changeBrush(e.deltaY < 0 ? 1 : -1) }, { passive: false })
let sleep
function wake() {
  if (hidden) return
  document.body.classList.remove("faded")
  clearTimeout(sleep)
  sleep = setTimeout(() => { if (!document.querySelector(".ui:hover, .source:hover, .toy:hover") && $("settings").hidden) document.body.classList.add("faded") }, 9000)
}
function changeBrush(d) {
  radius = Math.max(3, Math.min(30, radius + d))
  $("brush").value = radius; $("o-brush").textContent = radius
}

// ---------- Looping gestures ----------
let recording = null
const loops = []   // { dur, frames: [[t, hands]], start, turnNo }
function recordGesture() {
  if (!recording) { recording = { beginning: 0, frames: [] }; notice("Draw a gesture. Then press Stop and loop."); mark(); return }
  const g = recording
  recording = null
  if (g.frames.length > 3) {
    if (loops.length === 6) loops.shift()
    loops.push({ dur: g.frames.at(-1)[0] + 350, frames: g.frames, beginning: performance.now() })
    notice("Looping your gesture. Record others on top.")
  } else notice("Nothing recorded.")
  mark()
}
// Ready-made gestures (used by Surprise): a line of points traversed once.
function script(f, points, dur, delay = 0, girth = radius) {
  const frames = []
  for (let t = 0; t <= dur; t += 16) {
    const u = t / dur * (points.length - 1), i = Math.min(Math.floor(u), points.length - 2), s = u - i
    frames.push([t, [{ f, radius: girth, n: [0, 1].map(k => points[i][k] + (points[i + 1][k] - points[i][k]) * s) }]])
  }
  loops.push({ dur: dur + 100, frames, beginning: performance.now() + delay, oneTurnNo: true })
}
function handsOfLoops(now, list) {
  for (let k = loops.length - 1; k >= 0; k--) {
    const l = loops[k], passed = now - l.beginning
    if (passed < 0) continue
    if (l.oneTurnNo && passed > l.dur) { loops.splice(k, 1); continue }
    const t = passed % l.dur, q = l.frames
    let a = 0, z = q.length - 1
    while (a < z) { const m = (a + z + 1) >> 1; if (q[m][0] <= t) a = m; else z = m - 1 }
    if (t - q[a][0] > 60) continue   // a breath between one stroke and the next
    q[a][1].forEach((h, i) => {
      const [x, y] = toGrid(...h.n)
      list.push({ id: `g${l.beginning}-${Math.floor(passed / l.dur)}-${i}-${h.id ?? ""}`, f: h.f, radius: h.radius, x, y })
    })
  }
}
function sendHands(now) {
  const list = []
  for (const m of hands.values()) {
    const [x, y] = toGrid(...m.n)
    list.push({ id: m.id, f: m.f, radius, x, y })
  }
  if (recording?.beginning && list.length) recording.frames.push([now - recording.beginning, [...hands.values()].map(m => ({ id: m.id, f: m.f, radius, n: m.n }))])
  handsOfLoops(now, list)
  if (list.length || hadHands) post("hands", { hands: list, real: hands.size > 0 })
  hadHands = list.length > 0
}

// ---------- Planted sources and toys ----------
let orderPlanting = 0
function place(nx, ny) {
  if (nx !== undefined) return [nx, ny]
  const a = orderPlanting++ * 2.4
  return [0.5 + Math.cos(a) * 0.22, 0.5 + Math.sin(a) * 0.2]
}
function plant(kind, nx, ny, ang) {
  if (scene === 6 || scene === 4) return notice("Sources work in the other scenes.")
  ;[nx, ny] = place(nx, ny)
  const [x, y] = toGrid(nx, ny)
  post("plant", { kind, x, y, ang: ang ?? Math.atan2(0.5 - ny, 0.5 - nx) + (kind === 1 ? 0.5 : 0) })
}
function toy(kind, nx, ny) {
  if (scene === 6 || scene === 4) return notice("Toys float in the other scenes.")
  ;[nx, ny] = place(nx, ny)
  const [x, y] = toGrid(nx, ny)
  post("loose", { kind, x, y })
}
const DRAWING_TOY = {
  1: `<svg viewBox="-50 -50 100 100"><defs><radialGradient id="bl" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs><g class="spin"><circle r="48" fill="#f4efe6"/><path d="M0-48C30-30 30 30 0 48C62 40 62-40 0-48Z" fill="#ff3b52"/><path d="M0-48C-30-30-30 30 0 48C-62 40-62-40 0-48Z" fill="#2f8cff"/><path d="M0-48C-12-25-12 25 0 48C12 25 12-25 0-48Z" fill="#ffc83d"/></g><circle r="48" fill="url(#bl)"/></svg>`,
  2: `<svg viewBox="-50 -50 100 100"><defs><linearGradient id="fl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8f46a"/><stop offset=".5" stop-color="#4fbf45"/><stop offset="1" stop-color="#146a35"/></linearGradient></defs><g class="spin"><path d="M-46 34C-52-14-10-50 48-44C50 14 12 52-46 34Z" fill="url(#fl)"/><path d="M-50 38C-20 14 10-14 40-38M-24 17l-2-24M-4-1-2-28M-22 18 6 24M-2 0 30 4" stroke="#eaffb0" stroke-width="2.600" fill="none" stroke-linecap="round" opacity=".7"/></g></svg>`,
  3: `<svg viewBox="-50 -50 100 100"><g class="spin"><path d="M2-46 40 14H2Z" fill="#fffaf0"/><path d="M-3-34-30 14H-3Z" fill="#e4dccd"/><path d="M-50 14H50L30 40H-30Z" fill="#f6efe2"/><path d="M-50 14H50L42 24H-42Z" fill="#ff5a4e"/><path d="M-3-44V14M2-46V14" stroke="#b9ae9a" stroke-width="2"/></g></svg>`,
}
function handle(el, onGrab) {
  el.onpointerdown = e => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add("grab")
    const stir = onGrab(e)
    el.onpointermove = m => stir.walk(m)
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; el.classList.remove("grab"); stir.end?.() }
  }
}
function redrawSources() {
  const box = $("sources")
  if (box.querySelector(".grab")) return
  box.textContent = ""
  if (scene === 6 || scene === 4) return
  for (let i = 0; i < 32; i++) {
    const kind = sources[i * 8]
    // The bonfire's flames come with the scene and do not need a button.
    if (!kind || (scene === 1 && i < 7)) continue
    const [, name, , drawingIco] = SOURCES[kind - 1], d = document.createElement("div")
    d.className = "source"; d.title = `${name}: drag to move`
    d.innerHTML = ico(drawingIco) + `<button class="x" title="RemoveIt" aria-label="RemoveIt ${name}">×</button>` + (kind <= 2 ? '<span class="aim"><i title="Drag to aim"></i></span>' : "")
    let x = sources[i * 8 + 1], y = sources[i * 8 + 2], ang = sources[i * 8 + 3]
    const put = () => {
      const [sx, sy] = toScreen(x, y)
      d.style.left = sx + "px"; d.style.top = sy + "px"
      d.querySelector(".aim")?.style.setProperty("transform", `rotate(${ang}rad)`)
    }
    put()
    d.querySelector(".x").onpointerdown = e => { e.stopPropagation(); post("source", { i, remove: true }); d.remove() }
    handle(d, e => {
      const spinning = e.target.tagName === "I"
      return { walk: m => {
        if (spinning) { const [sx, sy] = toScreen(x, y); ang = Math.atan2(m.clientY - sy, m.clientX - sx) }
        else [x, y] = [0.5 + m.clientX / innerWidth * visX(), 0.5 + m.clientY / innerHeight * (H - 2)]
        post("source", { i, x, y, ang }); put()
      } }
    })
    box.append(d)
  }
}
const pieces = new Map()
function drawToys(before, alpha) {
  const box = $("toys")
  for (let i = 0; i < 16; i++) {
    const k = i * 8, kind = objects[k]
    let d = pieces.get(i)
    if (!kind || !box.contains(d)) {
      d?.remove(); pieces.delete(i); d = undefined
      if (!kind) continue
    }
    if (!d) {
      d = document.createElement("div")
      d.className = "toy"; d.dataset.kind = kind
      d.title = `${TOYS[kind - 1][1]}: drag and throw`
      d.innerHTML = DRAWING_TOY[kind] + '<button class="x" title="RemoveIt" aria-label="RemoveIt">×</button>'
      d.querySelector(".x").onpointerdown = e => { e.stopPropagation(); post("object", { i, remove: true }) }
      handle(d, () => ({
        walk: m => post("object", { i, x: 0.5 + m.clientX / innerWidth * visX(), y: 0.5 + m.clientY / innerHeight * (H - 2) }),
        end: () => post("object", { i, end: true }),
      }))
      box.append(d); pieces.set(i, d)
    }
    // Interpolates between the previous step and the current one.
    const old = before[k] === kind ? before : objects
    const [x, y, ang] = [1, 2, 5].map(j => old[k + j] + (objects[k + j] - old[k + j]) * alpha)
    const [sx, sy] = toScreen(x, y)
    const side = (H - 2) * [0, 0.05, 0.04, 0.055][kind] * 2 * innerHeight / (H - 2) * (kind === 3 ? 1.15 : 1)
    d.style.width = d.style.height = side + "px"
    d.style.transform = `translate(${sx - side / 2}px, ${sy - side / 2}px)`
    d.querySelector(".spin").setAttribute("transform", `rotate(${ang * 57.2958})`)
  }
}

// ---------- Sound: built-in beat and microphone (only after a click) ----------
let sound = null, ear = null
function hit() {
  if (sound) { clearInterval(sound.clock); sound.ctx.close(); sound = null; mark(); return }
  const ctx = new AudioContext(), output = ctx.createGain()
  output.gain.value = 0.22
  output.connect(ctx.destination)
  const hiss = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate)
  hiss.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1 })
  const note = (when, from, to, hard, volume, kind = "sine") => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = kind
    o.frequency.setValueAtTime(from, when); o.frequency.exponentialRampToValueAtTime(to, when + hard)
    g.gain.setValueAtTime(volume, when); g.gain.exponentialRampToValueAtTime(0.001, when + hard)
    o.connect(g).connect(output); o.start(when); o.stop(when + hard)
  }
  const noise = (when, cutAt, hard, volume) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = hiss; f.type = "highpass"; f.frequency.value = cutAt
    g.gain.setValueAtTime(volume, when); g.gain.exponentialRampToValueAtTime(0.001, when + hard)
    s.connect(f).connect(g).connect(output); s.start(when); s.stop(when + hard)
  }
  let step = 0, when = ctx.currentTime + 0.05
  const markAs = (kind, n) => setTimeout(() => { if (sound && !paused) post("hit", { kind, n }) }, (when - ctx.currentTime) * 1000)
  const play = () => {
    while (when < ctx.currentTime + 0.12) {
      const i = step % 16
      if (i === 0 || i === 8 || i === 11) { note(when, 130, 42, 0.34, 1); markAs("kick", step) }
      if (i === 4 || i === 12) { noise(when, 1400, 0.16, 0.55); markAs("box", step) }
      if (i % 2 === 0) { noise(when, 7000, 0.045, 0.25); if (i % 4 === 2) markAs("hihat", step) }
      // A simple bass line so the beat has a melody.
      if (i % 4 === 0) note(when, [55, 55, 65.4, 49][Math.floor(step / 16) % 4] * 2, [55, 55, 65.4, 49][Math.floor(step / 16) % 4], 0.4, 0.35, "triangle")
      step++; when += 60 / 104 / 4
    }
  }
  sound = { ctx, clock: setInterval(play, 25) }
  play(); mark()
}
async function microphone() {
  if (ear) { ear.flow.getTracks().forEach(t => t.stop()); ear.ctx.close(); ear = null; $("mic").classList.remove("active"); return }
  try {
    const flow = await navigator.mediaDevices.getUserMedia({ audio: true })
    const ctx = new AudioContext(), an = ctx.createAnalyser()
    an.fftSize = 1024
    ctx.createMediaStreamSource(flow).connect(an)
    ear = { flow, ctx, an, data: new Uint8Array(an.frequencyBinCount), average: 0, wait: 0 }
    $("mic").classList.add("active")
    notice("Talk, clap or play some music.")
  } catch { notice("Microphone unavailable. Everything else still works without it.") }
}
function listen() {
  if (!ear) return
  ear.an.getByteFrequencyData(ear.data)
  let bass = 0
  for (let i = 1; i < 40; i++) bass += ear.data[i] / 255 / 39
  ear.average = ear.average * 0.94 + bass * 0.06
  if (ear.wait-- <= 0 && bass > 0.18 && bass > ear.average * 1.3) {
    post("explode", { x: W * (0.2 + Math.random() * 0.6), y: H * (0.2 + Math.random() * 0.6), force: 0.5 + bass * 2 })
    ear.wait = 14
  }
}

// ---------- Surprise: combinations worth seeing ----------
const circle = (cx, cy, rx, ry, laps = 1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * 6.283 * laps; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] })
const SURPRISES = [
  { scene: 0, text: "Whirlpool regatta: three boats and a vortex.", make() {
    plant(4, 0.5, 0.5); toy(3, 0.3, 0.45); toy(3, 0.68, 0.4); toy(3, 0.55, 0.72)
    script(0, circle(0.5, 0.5, 0.24, 0.3), 2200)
  } },
  { scene: 0, text: "Fuse: the oil is drawn, the fire has just touched it.", make() {
    const spiral = Array.from({ length: 60 }, (_, i) => { const a = i * 0.21, r = 0.04 + i * 0.0058; return [0.5 + Math.cos(a) * r * 0.7, 0.5 + Math.sin(a) * r] })
    script(11, spiral, 1500, 300, 9); script(6, spiral.slice(0, 4), 350, 2100, 9)
  } },
  { scene: 1, text: "Blizzard on the bonfire: ice falling, steam rising.", make() {
    script(7, [[0.2, 0.2], [0.8, 0.22], [0.25, 0.4], [0.75, 0.55], [0.5, 0.6]], 3200, 500, 16); toy(2, 0.35, 0.3); toy(2, 0.66, 0.25)
  } },
  { scene: 0, text: "Arm wrestling: two fans and a ball in the middle.", make() {
    plant(2, 0.12, 0.5, 0); plant(2, 0.88, 0.52, Math.PI); plant(1, 0.5, 0.15, 1.57); plant(1, 0.5, 0.85, -1.57); toy(1, 0.5, 0.5); toy(2, 0.4, 0.3)
  } },
  { scene: 2, text: "Watercolor lake: leaves, a boat and a drain.", make() {
    plant(3, 0.5, 0.62); toy(2, 0.3, 0.3); toy(2, 0.7, 0.25); toy(3, 0.6, 0.45)
    script(0, [[0.15, 0.5], [0.45, 0.28], [0.85, 0.55]], 1400, 200, 14)
  } },
  { scene: 5, text: "Visitors in the galaxy: balls orbiting the core.", make() {
    toy(1, 0.3, 0.5); toy(1, 0.7, 0.5); toy(3, 0.5, 0.2)
  } },
]
let surprise = Math.floor(Math.random() * SURPRISES.length)
function surpriseMe() {
  const s = SURPRISES[surprise++ % SURPRISES.length]
  for (let i = loops.length - 1; i >= 0; i--) loops.splice(i, 1)
  chooseScene(s.scene)
  s.make()
  notice(s.text)
  mark()
}

// ---------- Interface ----------
for (const c of SCENES) {
  const e = document.createElement("button")
  e.textContent = c.name
  e.onclick = () => chooseScene(c.id)
  $("scenes").append(e)
  $("selector").add(new Option(c.name, c.id))
}
$("selector").onchange = e => chooseScene(+e.target.value)
const say = text => { $("tip").textContent = text; $("tip").classList.toggle("ve", !!text) }
function button(name, desc, drawingIco) {
  const e = document.createElement("button")
  e.innerHTML = ico(drawingIco) + name
  e.setAttribute("aria-label", `${name}: ${desc}`)
  e.onpointerenter = ev => { if (ev.pointerType !== "touch") say(desc) }
  e.onpointerleave = () => say("")
  return e
}
TOOLS.forEach(([f, name, desc, d], i) => {
  const e = button(name, desc, d)
  e.dataset.f = f
  if (i > 2) e.classList.add("extra")
  e.onclick = () => { tool = f; mark(); document.body.classList.remove("more"); if (matchMedia("(pointer: coarse)").matches) { say(desc); setTimeout(() => say(""), 2500) } }
  $("bar").append(e)
})
const openRelease = button("Drop in", "Sources that keep acting and toys that float.", '<path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="10"/>')
openRelease.className = "plant"
openRelease.onclick = () => { $("release").hidden = !$("release").hidden; document.body.classList.remove("more"); say("") }
const openMore = button("More", "The other tools.", '<circle cx="5" cy="12" r="1.500"/><circle cx="12" cy="12" r="1.500"/><circle cx="19" cy="12" r="1.500"/>')
openMore.className = "more-button"
openMore.onclick = () => { document.body.classList.toggle("more"); $("release").hidden = true }
$("bar").insertAdjacentHTML("beforeend", '<span class="sep"></span>')
$("bar").append(openRelease, openMore)
for (const [group, list, make] of [["sources-menu", SOURCES, plant], ["toys-menu", TOYS, toy]]) {
  for (const [kind, name, desc, d] of list) {
    const e = button(name, desc, d)
    let arr = null
    e.onpointerdown = ev => { arr = [ev.clientX, ev.clientY]; e.setPointerCapture(ev.pointerId) }
    e.onpointerup = ev => {
      if (!arr) return
      const far = Math.hypot(ev.clientX - arr[0], ev.clientY - arr[1]) > 30
      arr = null
      make(kind, ...(far ? [ev.clientX / innerWidth, ev.clientY / innerHeight] : []))
      $("release").hidden = true; say("")
    }
    e.onclick = ev => { if (ev.detail === 0) make(kind) }
    $(group).append(e)
  }
}
PALETTES.forEach(([name, colors], i) => {
  const e = document.createElement("button")
  e.title = name; e.setAttribute("aria-label", name)
  e.style.background = `linear-gradient(135deg, ${colors.join(", ")})`
  e.onclick = () => choosePalette(i)
  $("palettes").append(e)
})
const ACTIONS = {
  surprise: surpriseMe,
  record: recordGesture,
  hit,
  pause: () => { paused = !paused; post("pause", { v: paused }); mark() },
  clear: () => { loops.length = 0; recording = null; assemble(); mark() },
  save: () => { saveImage = true },
  settings: () => { $("settings").hidden = !$("settings").hidden; $("release").hidden = true },
}
for (const e of document.querySelectorAll("[data-a]")) e.onclick = ACTIONS[e.dataset.a]
$("forget").onclick = () => { loops.length = 0; mark() }
for (const id of ["persist", "visc", "grav", "vort"]) $(id).oninput = settings
$("brush").oninput = e => { radius = +e.target.value; $("o-brush").textContent = radius }
$("mirror").onclick = () => { mirror = !mirror; settings(); mark() }
$("mic").onclick = microphone
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === "SELECT") return
  const k = e.key.toLowerCase()
  if (/^[0-9]$/.test(k)) tool = TOOLS[(+k + 9) % 10][0]
  else if (k === " ") { e.preventDefault(); ACTIONS.pause() }
  else if (k === "c") ACTIONS.clear()
  else if (k === "s") saveImage = true
  else if (k === "r") surpriseMe()
  else if (k === "g") recordGesture()
  else if (k === "b") hit()
  else if (k === "p") choosePalette((palette + 1) % PALETTES.length)
  else if (k === "q" || k === "e") chooseScene((scene + (k === "e" ? 1 : 6)) % 7)
  else if (k === "m") $("mirror").onclick()
  else if (k === "h") { hidden = !hidden; document.body.classList.toggle("faded", hidden) }
  else if (k === "[" || k === "]") changeBrush(k === "]" ? 1 : -1)
  else return
  mark()
})

// ---------- Draw loop ----------
let fullWidth = 0, height = 0
function resizeAll() {
  // At most ~2.1 million pixels: the simulation is soft, more than that only burns battery.
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const scale = Math.min(dpr, Math.sqrt(2_100_000 / (innerWidth * innerHeight)))
  const l = Math.round(innerWidth * scale), a = Math.round(innerHeight * scale)
  if (l !== fullWidth || a !== height) { fullWidth = l; height = a; drawing.size(l, a) }
  if (W) {
    if (Math.abs(Math.log(visX() / (H - 2) / (innerWidth / innerHeight))) > 0.14) assemble()
    else { redrawSources(); area() }
  }
}
let wait
addEventListener("resize", () => { clearTimeout(wait); wait = setTimeout(resizeAll, 120) })
document.addEventListener("visibilitychange", () => post("pause", { v: paused || document.hidden }))

const used = []
let objectsBefore = objects
worker.onmessage = ({ data: m }) => {
  if (m.W !== W || m.H !== H || m.scene !== scene) return
  drawing.receive(m)
  objectsBefore = objects; objects = m.objects
  clock = m.clock; waves = m.waves; ms = m.ms
  tFrame = performance.now()
  if (m.sources) { sources = m.sources; redrawSources() }
  // Slow machine: switches to a smaller grid, once.
  if (!m.advancing && ++frames === 200 && ms > 13 && budget > 50000) { budget *= 0.7; assemble() }
  if (frames % 30 === 0) $("measured").textContent = `Blood: ${ms.toFixed(1)} ms per step, off screen · grid ${W - 2}×${H - 2} · ${(wasm.length / 1024).toFixed(0)} KB of WebAssembly`
  // Returns the memories already used, so the engine does not allocate on every step.
  used.length = 0
  for (const a of [m.ink, m.matter, m.points, m.spheres, m.wallAt]) if (a) used.push(a.buffer)
  if (used.length) post("giveBack", { bufs: used }, used.slice())
}

const vectorWaves = new Float32Array(32)
let before = 0, listened = 0
function frame(t) {
  requestAnimationFrame(frame)
  hz = hz * 0.95 + Math.min(t - (before || t - 16.7), 50) * 0.05
  before = t
  const now = performance.now()
  sendHands(now)
  if (now - listened > 16) { listened = now; listen() }
  // On 60 Hz screens there is nothing to interpolate; on 120 Hz ones the halfway point comes from here.
  const alpha = hz > 13 ? 1 : Math.min(1, (now - tFrame) / 16.7)
  drawToys(objectsBefore, alpha)
  ring.style.width = ring.style.height = radius * 2 * innerHeight / 274 + "px"
  vectorWaves.fill(0)
  waves.forEach(([x, y, age, force], k) => vectorWaves.set([(x - 0.5) / visX(), 1 - (y - 0.5) / (H - 2), age, force], k * 4))
  drawing.frame({ mode: scene, time: clock, alpha, cut: cut(), waves: vectorWaves })
  if (saveImage) {
    saveImage = false
    screen.toBlob(blob => {
      const a = document.createElement("a")
      a.href = URL.createObjectURL(blob); a.download = `fluid-${Date.now()}.png`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      notice("Image saved.")
    })
  }
}

ring.hidden = true
resizeAll()
const seed = wasm.slice()
post("beginning", { wasm: seed }, [seed.buffer])
chooseScene(0)
wake()
requestAnimationFrame(frame)
// After opening, compiles what the other scenes will use.
setTimeout(() => drawing.warm(), 600)
