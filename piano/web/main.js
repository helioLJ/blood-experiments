// The glue: reads the clock, asks Blood what there is to see, hands it to the GPU. Sound: worklet.js.
import { load } from "../../tools/blood.js"
import { PIECES } from "./pieces.js"
import { SOURCE } from "./worklet.js"
import { create } from "./gpu.js"

const { b, alloc, f32, u8, bytes } = load()
const TA = b.piano_schedule_size(), TF = b.piano_smoke_size()
const N_SPARKS = 2400, MAX_VIS = 1400, MAX_RIBBON = 700, FW = 200, FH = 112
// Areas JS lends to Blood.
const P = {
  schedule: alloc(TA * 4), data: alloc(65536), smoke: alloc(TF * 4), grid: alloc(FW * FH * 4),
  sparks: alloc(N_SPARKS * 32), keyboard: alloc(88 * 16), visibleOnes: alloc(MAX_VIS * 24),
  pressed: alloc(88 * 8), impacts: alloc(64 * 12), ribbon: alloc(MAX_RIBBON * 24), band: alloc(8), nextOne: alloc(12),
}
for (const [p, n] of [[P.schedule, TA], [P.smoke, TF], [P.sparks, N_SPARKS * 8]]) f32(p, n).fill(0)
b.piano_keyboard(P.keyboard, 88 * 4)
const KEYS = Array.from({ length: 88 }, (_, k) => {
  const v = f32(P.keyboard + k * 16, 4)
  return { midi: k + 21, x: v[0], w: v[1], black: v[2] > 0 }
})
// Voice colors: melody, right hand, left hand, you.
const COLOR = [[1.0, 0.56, 0.12], [1.0, 0.055, 0.19], [0.14, 0.31, 1.0], [0.06, 0.9, 0.62]]
const LOOKAHEAD = 3.1
// Each piece has a world (see world.frag); 4 is the free-play one.
const WORLD = [0, 1, 2, 3], FREE = 4
const LETTER = ["A", "W", "S", "E", "D", "F", "T", "G", "Y", "H", "U", "J"] // by pitch class, starting at C

const $ = id => document.getElementById(id)
const canvas = $("screen")
const gpu = create(canvas)
if (!gpu) $("error").style.display = "grid"

// ---------- page state ----------
let piece = 0, free = false, playing = false, heard = false
let pos = 3.6, dur = 1, vel = 1, idSound = 0
let report = null, previous = 0, cursorSpark = 0
const squeeze = new Float32Array(88), flash = new Float32Array(88), voiceOf = new Uint8Array(88)
const alive = [] // notes played by you: { midi, since, until }
const lights = new Uint8Array(88 * 4)
// Camera: which stretch of the keyboard is on screen (0..1).
let cam0 = 0, cam1 = 1, whole = false
// Scenery: previous world, current world and the transition between them; what the music lights up.
let worldA = 0, worldB = 0, blend = 1, energy = 0, glint = 0, radius = 0, seedVal = 1
let colorGlint = [1, 0.5, 0.2]
const waves = new Float32Array(40)
let nextOneWave = 0, swapping = false
// Teach me: the note the piece is waiting for.
let teach = false, target = null, hits = 0, missed = 0
// Concert mode: the interface disappears when nobody moves.
let stirred = 0, optional = 0

function changeWorld(m) {
  if (m === worldB) return
  worldA = worldB; worldB = m; blend = 0
}

// ---------- sound ----------
let ctx = null, node = null, gain = null, connecting = null
async function connectSound() {
  if (connecting) return connecting
  return (connecting = (async () => {
    ctx = new AudioContext({ latencyHint: "interactive" })
    ctx.resume()
    // Chrome refuses a Blob on file:// pages (null origin); it accepts a data: URL.
    const blob = () => URL.createObjectURL(new Blob([SOURCE], { type: "text/javascript" }))
    const data = "data:text/javascript;charset=utf-8," + encodeURIComponent(SOURCE)
    await ctx.audioWorklet.addModule(data).catch(() => ctx.audioWorklet.addModule(blob()))
    node = new AudioWorkletNode(ctx, "piano", { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { wasm: bytes } })
    gain = ctx.createGain()
    gain.gain.value = Number($("vol").value) ** 2 // 1 = the measured level, peak at -1 dBFS
    node.connect(gain).connect(ctx.destination)
    node.port.onmessage = e => { if (e.data.id === idSound) report = e.data }
    postSchedule()
    post({ kind: "vel", v: vel })
    aimIn(pos)
  })())
}
const post = m => node?.port.postMessage(m)
function postSchedule() { report = null; post({ kind: "schedule", data: f32(P.schedule, TA).slice(), t: pos, id: ++idSound }) }

// ---------- transport ----------
function loadPiece(i) {
  piece = i
  const bin = Uint8Array.from(atob(PIECES[i].data), c => c.charCodeAt(0))
  u8(P.data, bin.length).set(bin)
  b.piano_arrange(P.data, bin.length, P.schedule, TA)
  dur = f32(P.schedule, TA)[2]
  $("title").textContent = PIECES[i].name
  $("sub").textContent = PIECES[i].sub
  $("end").textContent = clockText(dur)
  markTab()
  changeWorld(WORLD[i])
}
const clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
function markTab() { [...$("pieces").children].forEach((bt, i) => bt.setAttribute("aria-selected", free ? i === PIECES.length : i === piece)) }
function goTo(t) {
  pos = Math.min(Math.max(t, 0), dur)
  previous = pos
  report = null
  post({ kind: "go", t: pos, id: ++idSound })
  aimIn(pos)
}
/** Finds the next note to teach from `t` on and says how far the clock may go. */
function aimIn(t) {
  target = null
  if (teach && !free && b.piano_next_one_melody(P.schedule, TA, t, P.nextOne, 3)) {
    const v = f32(P.nextOne, 3)
    target = { at: v[0], midi: v[1] }
  }
  post({ kind: "teach", on: teach && !free, limit: target ? target.at - 0.003 : -1 })
}
function setPlaying(on) {
  playing = on
  report = null
  post({ kind: "play", on, t: pos, id: ++idSound })
  $("play").innerHTML = on
    ? '<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="3.5" height="12" rx="1"/><rect x="8.5" y="1" width="3.5" height="12" rx="1"/></svg>'
    : '<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M3 1.2 13 7 3 12.8z"/></svg>'
}
async function begin(again) {
  await connectSound()
  if (ctx.state === "suspended") await ctx.resume()
  if (!heard) { heard = true; $("invite").classList.add("outside") }
  if (again) { goTo(0); setPlaying(true) }
}
function choose(i) {
  free = false
  loadPiece(i)
  pos = 0; previous = 0
  if (node) postSchedule()
  begin(true)
}
/** End of a piece: a card announces the next one while the world changes. */
function passByAhead() {
  if (swapping) return
  swapping = true
  const i = (piece + 1) % PIECES.length, c = $("card")
  c.querySelector("b").textContent = PIECES[i].name
  c.querySelector("i").textContent = PIECES[i].sub
  c.classList.add("visible")
  changeWorld(WORLD[i])
  setTimeout(() => { if (!free && pos > dur) choose(i); c.classList.remove("visible"); swapping = false }, 3200)
}
function modeFree() {
  free = true
  markTab()
  changeWorld(FREE)
  target = null
  teach = false
  $("teach").setAttribute("aria-pressed", false)
  post({ kind: "teach", on: false, limit: -1 })
  $("title").textContent = "You play"
  $("sub").textContent = "Computer keyboard or click the keys; Shift holds the pedal"
  begin(false).then(() => setPlaying(false))
}

for (const [i, p] of [...PIECES, { name: "Free play" }].entries()) {
  const bt = document.createElement("button")
  const short = ["Für Elise", "Moonlight", "Pathétique", "Moonlight: Presto", "Free play"][i]
  bt.textContent = short
  bt.title = p.sub ? `${p.name}, ${p.sub}` : p.name
  bt.setAttribute("role", "tab")
  bt.onclick = () => { bt.blur(); i < PIECES.length ? choose(i) : modeFree() }
  $("pieces").append(bt)
}
$("listen").onclick = () => begin(true)
$("play").onclick = async () => {
  $("play").blur()
  if (!heard) return begin(true)
  if (free) { free = false; loadPiece(piece); postSchedule(); aimIn(pos) }
  await connectSound(); ctx.resume()
  setPlaying(!playing)
}
$("teach").onclick = async () => {
  $("teach").blur()
  teach = !teach
  hits = 0
  $("teach").setAttribute("aria-pressed", teach)
  if (!teach) return aimIn(pos)
  if (free) { free = false; loadPiece(piece); postSchedule() }
  await begin(!heard || !playing)
  aimIn(pos)
}
$("vel").addEventListener("change", e => e.target.blur())
$("eighty").onclick = () => { $("eighty").blur(); whole = !whole; $("eighty").setAttribute("aria-pressed", whole) }
$("vel").onchange = e => { vel = Number(e.target.value); e.target.blur(); report = null; post({ kind: "vel", v: vel }) }
$("vol").oninput = e => { if (gain) gain.gain.setTargetAtTime(Number(e.target.value) ** 2, ctx.currentTime, 0.02) }
const bar = $("bar")
const byBar = e => { const r = bar.getBoundingClientRect(); goTo((e.clientX - r.left) / r.width * dur) }
bar.onpointerdown = e => { if (free) return; bar.setPointerCapture(e.pointerId); byBar(e) }
bar.onpointermove = e => { if (bar.hasPointerCapture(e.pointerId)) byBar(e) }

// ---------- you play ----------
const prey = new Map() // source (finger or key) -> midi
function press(origin, midi, force, fromKeyboard = false) {
  if (prey.get(origin) === midi) return
  loose(origin)
  let hit = false
  if (target && playing && pos > target.at - 0.45) {
    // On the computer keyboard, the same note counts in any octave.
    if (fromKeyboard ? midi % 12 === target.midi % 12 : midi === target.midi) {
      midi = target.midi; force = 0.72; hit = true
      hits++
      aimIn(target.at + 0.02)
    } else { missed = 1; hits = 0 }
  }
  if (midi < 21 || midi > 108) return
  prey.set(origin, midi)
  const now = performance.now() / 1000
  alive.push({ midi, since: now, until: null, voice: hit ? 0 : 3 })
  const k = midi - 21
  voiceOf[k] = hit ? 0 : 3; flash[k] = 1
  spark(k, force, voiceOf[k], hit ? 40 : 22)
  connectSound().then(() => { ctx.resume(); if (prey.get(origin) === midi || now > performance.now() / 1000 - 0.3) post({ kind: "key", midi, force }); if (prey.get(origin) !== midi) post({ kind: "loose", midi }) })
}
function loose(origin) {
  const midi = prey.get(origin)
  if (midi === undefined) return
  prey.delete(origin)
  for (const v of alive) if (v.midi === midi && v.until === null) v.until = performance.now() / 1000
  if (![...prey.values()].includes(midi)) post({ kind: "loose", midi })
}
function keyIn(x, y) {
  const { W, keyboardY, keyH } = measures
  if (y < keyboardY - 4 || y > keyboardY + keyH + 10) return null
  const u = cam0 + x / W * (cam1 - cam0), v = (y - keyboardY) / keyH
  const inside = k => u >= k.x && u < k.x + k.w
  const t = (v < 0.62 && KEYS.find(k => k.black && inside(k))) || KEYS.find(k => !k.black && inside(k))
  return t ? { midi: t.midi, force: 0.4 + 0.5 * Math.min(Math.max(t.black ? v / 0.62 : v, 0), 1) } : null
}
const fingers = new Set()
canvas.onpointerdown = e => {
  const t = keyIn(e.clientX, e.clientY)
  if (!t) return
  e.preventDefault()
  canvas.setPointerCapture(e.pointerId); fingers.add(e.pointerId)
  if (!heard) { heard = true; $("invite").classList.add("outside"); modeFree() }
  press("p" + e.pointerId, t.midi, t.force)
}
canvas.onpointermove = e => {
  const t = keyIn(e.clientX, e.clientY)
  canvas.style.cursor = t ? "pointer" : "default"
  if (!fingers.has(e.pointerId)) return
  t ? press("p" + e.pointerId, t.midi, t.force) : loose("p" + e.pointerId)
}
canvas.onpointerup = canvas.onpointercancel = e => { fingers.delete(e.pointerId); loose("p" + e.pointerId) }

const MAP = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon"]
let octave = 4
const wake = () => { stirred = performance.now() }
addEventListener("pointermove", wake)
addEventListener("pointerdown", wake)
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.code === "Space" || e.code.startsWith("Arrow") || e.code === "Escape" || e.code === "Tab") wake()
  if (e.code === "Space") { e.preventDefault(); if (!e.repeat) $("play").onclick() }
  else if (e.code === "ArrowLeft") goTo(pos - 5)
  else if (e.code === "ArrowRight") goTo(pos + 5)
  else if (e.code === "KeyZ") octave = Math.max(1, octave - 1)
  else if (e.code === "KeyX") octave = Math.min(6, octave + 1)
  else if (e.key === "Shift") post({ kind: "pedal", on: true })
  else if (MAP.includes(e.code) && !e.repeat) {
    if (!heard) { heard = true; $("invite").classList.add("outside"); modeFree() }
    press(e.code, 12 * (octave + 1) + MAP.indexOf(e.code), 0.68, true)
  }
})
addEventListener("keyup", e => { if (e.key === "Shift") post({ kind: "pedal", on: false }); loose(e.code) })
addEventListener("blur", () => { for (const o of [...prey.keys()]) loose(o); post({ kind: "pedal", on: false }) })

// ---------- layout and camera ----------
let measures = { W: 1, H: 1, keyboardY: 1, keyH: 1, topY: 0, scale: 1 }
function measure() {
  const W = innerWidth, H = innerHeight, scale = Math.min(devicePixelRatio || 1, 2)
  const topY = document.querySelector("header").offsetHeight - 20
  measures = { W, H, scale, topY, keyH: 100, keyboardY: H - 114 }
  heightOfKeys()
  gpu?.size(Math.round(W * scale), Math.round(H * scale), W, H)
}
/** Wider keys (camera closer) get taller. */
function heightOfKeys() {
  const { W, H } = measures
  const white = W / (cam1 - cam0) / 52
  measures.keyH = Math.round(Math.min(Math.max(white * 5.7, 70), H * (W < H ? 0.17 : 0.21)))
  measures.keyboardY = H - measures.keyH - 14
}
addEventListener("resize", measure)

/** Points the camera at the stretch the music is using, without jolts. */
function camera(dt) {
  const { W, H } = measures
  const upright = W < H
  const white = 1 / 52
  // At least five octaves on a computer; on an upright phone, enough for a finger.
  // Upright and learning, only the melody hand: that is where the finger goes.
  const melodyOnly = upright && teach
  const minimum = (melodyOnly ? 11 : upright ? 14 : 36) * white
  let a = 0, z = 1
  if (free) {
    if (upright) { a = 23 * white; z = 38 * white } // C3 to C5
  } else if (!whole && b.piano_band(P.schedule, TA, pos - (upright ? 0.5 : 2), pos + (melodyOnly ? 3 : upright ? 5 : 11), melodyOnly ? 0 : 2, P.band, 2)) {
    const v = f32(P.band, 2)
    a = v[0] - 1.6 * white; z = v[1] + 1.6 * white
  } else if (!whole) { a = cam0; z = cam1 }
  if (z - a < minimum) { const m = (a + z) / 2; a = m - minimum / 2; z = m + minimum / 2 }
  if (a < 0) { z -= a; a = 0 }
  if (z > 1) { a -= z - 1; z = 1 }
  a = Math.max(a, 0)
  // Opens fast (nothing may fall off screen) and closes slowly.
  const step = (current, fresh, opening) => current + (fresh - current) * Math.min(1, dt * (opening || free ? 2.6 : upright ? 1.4 : 0.6))
  cam0 = step(cam0, a, a < cam0); cam1 = step(cam1, z, z > cam1)
  heightOfKeys()
}

// ---------- frame ----------
function spark(k, force, voice, count) {
  const t = KEYS[k]
  cursorSpark = b.piano_sparks_birth(P.sparks, N_SPARKS * 8, t.x + t.w / 2, force, voice, count, cursorSpark)
}

const instNotes = new Float32Array((MAX_VIS + 200) * 8), instKeys = new Float32Array(130 * 10), instFlashes = new Float32Array(100 * 4)
const letters = Array.from({ length: 24 }, () => { const e = document.createElement("span"); e.hidden = true; $("letters").append(e); return e })

function pieceClock(dt) {
  if (!heard) { // silent showcase: the scene plays by itself and starts over
    pos = pos + dt > 26 ? 0 : pos + dt
    return
  }
  if (!playing) return
  const roof = target ? target.at - 0.003 : Infinity // teach me: waits right before the note
  if (report && ctx) {
    // The image follows what is leaving the speaker now, not what was just computed.
    const ts = ctx.getOutputTimestamp?.()
    const listening = ts?.contextTime > 0
      ? ts.contextTime + (performance.now() - ts.performanceTime) / 1000
      : ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0)
    const target = report.pos - (report.when - listening) * vel
    const predicted = pos + dt * vel
    pos = Math.abs(target - predicted) > 0.12 ? target : predicted + (target - predicted) * 0.12
    pos = Math.max(Math.min(pos, roof), 0)
  } else if (ctx?.state === "running") pos = Math.min(pos + dt * vel, roof)
  if (pos > dur + 0.4) passByAhead()
}

let last = 0, clock = 0, textBar = "", textTip = "", tipSince = 0
function frame(ms) {
  requestAnimationFrame(frame)
  if (document.hidden || !gpu) return
  const dt = Math.min(last ? (ms - last) / 1000 : 1 / 60, 0.05)
  last = ms; clock += dt
  const now = performance.now() / 1000
  pieceClock(dt)
  camera(dt)
  const { W, H, keyboardY, keyH, topY, scale } = measures
  const width = W / (cam1 - cam0), xOf = u => (u - cam0) * width
  const pps = (keyboardY - topY) / LOOKAHEAD
  // Concert mode: 3 s without the mouse and only the stage remains.
  // (hovering the controls, or with the tempo menu open, they stay)
  const using = document.activeElement?.tagName === "SELECT" || document.querySelector("header nav:hover, header .controls:hover")
  const alone = heard && playing && !free && !teach && !using && performance.now() - stirred > 3000
  document.body.classList.toggle("hiddenOne", alone)
  optional += ((alone ? 1 : 0) - optional) * Math.min(1, dt * 2)
  blend = Math.min(1, blend + dt / 1.8)
  energy *= Math.exp(-dt * 0.9); glint *= Math.exp(-dt * 4.5); radius *= Math.exp(-dt * 3.8); missed *= Math.exp(-dt * 4)
  for (let i = 0; i < 10; i++) waves[i * 4 + 1] += dt

  // Who is pressed and who just struck.
  const forces = new Float32Array(88)
  if (!free) {
    b.piano_keys(P.schedule, TA, pos, P.pressed, 176)
    const a = f32(P.pressed, 176)
    for (let k = 0; k < 88; k++) if (a[k * 2 + 1] > 0) { forces[k] = a[k * 2]; voiceOf[k] = a[k * 2 + 1] - 1 }
    if (pos > previous && pos - previous < 0.3 && (playing || !heard)) {
      const n = b.piano_impacts(P.schedule, TA, previous, pos, P.impacts, 64 * 3)
      const v = f32(P.impacts, n * 3).slice()
      let sum = 0, strong = 0, voice0 = 1
      for (let i = 0; i < n; i++) {
        const k = v[i * 3] - 21, f = v[i * 3 + 1], voice = v[i * 3 + 2]
        sum += f
        if (f > strong) { strong = f; voice0 = voice }
        energy = Math.min(1, energy + f * f * 0.22)
        waves.set([xOf(KEYS[k].x + KEYS[k].w / 2), 0, 0.3 + f], (nextOneWave = (nextOneWave + 1) % 10) * 4)
        flash[k] = 0.55 + f * 0.75
        voiceOf[k] = voice
        squeeze[k] *= 0.3 // repeated key: goes up for an instant and down again
        spark(k, f, voice, 5 + Math.round(f * f * 42))
      }
      // Strong chord: the background lights up. In the Presto, sforzandos call the lightning.
      if (n >= 2 && sum > 1.3 || strong > 0.72) {
        const fresh = Math.min(1, sum / 2.6)
        if (fresh > glint) { glint = fresh; colorGlint = COLOR[voice0] }
        if (worldB === 3 && n >= 3 && strong > 0.6 && radius < 0.25) { radius = 1; seedVal = 1 + Math.random() * 60 }
      }
    }
  }
  previous = pos
  for (const m of prey.values()) { forces[m - 21] = 0.75; voiceOf[m - 21] = 3 }

  // Smoke and embers while the key is down.
  for (let k = 0; k < 88; k++) {
    const t = KEYS[k], x = t.x + t.w / 2, c = COLOR[voiceOf[k]]
    if (forces[k] > 0 || flash[k] > 0.05) {
      const f = forces[k] * 0.22 + flash[k] * flash[k] * 0.5
      b.piano_smoke_blow(P.smoke, TF, x, f * dt * 60, c[0], c[1], c[2])
      if (forces[k] > 0 && Math.random() < dt * 22 * forces[k]) spark(k, forces[k] * 0.45, voiceOf[k], 1)
    }
    squeeze[k] += ((forces[k] > 0 ? 1 : 0) - squeeze[k]) * Math.min(1, dt * (forces[k] > 0 ? 38 : 16))
    flash[k] *= Math.exp(-dt * 5.5)
    const light = Math.min(1, squeeze[k] * 0.75 + flash[k] * 0.6)
    for (let j = 0; j < 3; j++) lights[k * 4 + j] = c[j] * light * 255
    lights[k * 4 + 3] = 255
  }
  b.piano_smoke_step(P.smoke, TF, dt * 60, clock)
  b.piano_smoke_develop(P.smoke, TF, P.grid, FW * FH * 4)
  b.piano_sparks_step(P.sparks, N_SPARKS * 8, dt, clock)

  // Bars of light: the piece's and yours.
  let nn = 0
  const barNote = (k, y0, y1, voice, force, sounding) => {
    // A strong note is wider (and brighter, in the shader).
    const t = KEYS[k], w = t.w * width * (t.black ? 0.98 : 0.84) * (0.62 + 0.5 * Math.min(force, 1))
    instNotes.set([xOf(t.x) + (t.w * width - w) / 2, y0, w, Math.max(y1, y0 + 9), voice, force, sounding, t.black ? 1 : 0], nn++ * 8)
  }
  let nl = 0, nf = 0
  if (!free) {
    const n = b.piano_visible_ones(P.schedule, TA, pos, LOOKAHEAD + 0.3, P.visibleOnes, MAX_VIS * 6)
    const v = f32(P.visibleOnes, n * 6)
    for (const black of [false, true]) for (let i = 0; i < n; i++) {
      const o = i * 6, k = v[o] - 21
      if (KEYS[k].black !== black) continue
      const at = v[o + 1], until = v[o + 2]
      barNote(k, keyboardY - until * pps + 2, keyboardY - at * pps, v[o + 4], v[o + 3], at <= 0 && until > 0 ? 1 : 0)
      // Teach me: the computer-keyboard letter on each upcoming melody note.
      if (teach && v[o + 4] === 0 && at > -0.05 && nl < letters.length) {
        const t = KEYS[k], y = keyboardY - Math.max(at, 0) * pps - 18
        const eTarget = target && Math.abs(pos + at - target.at) < 0.01 && target.midi === v[o]
        if (y > topY) {
          const e = letters[nl++]
          e.hidden = false; e.textContent = LETTER[v[o] % 12]; e.className = eTarget ? "target" : ""
          e.style.transform = `translate(${xOf(t.x + t.w / 2)}px, ${y}px)`
        }
      }
    }
    nf = b.piano_ribbon(P.schedule, TA, pos, LOOKAHEAD, P.ribbon, MAX_RIBBON * 6)
  }
  for (let i = nl; i < letters.length; i++) letters[i].hidden = true
  if (target && playing && pos > target.at - 0.02) { // waiting: the right key pulses
    const k = target.midi - 21
    voiceOf[k] = 3; squeeze[k] = 0.25 + 0.2 * Math.sin(clock * 7)
    lights.set([15, 230, 160, 255].map((c, j) => j < 3 ? c * squeeze[k] : c), k * 4)
  }
  for (let i = alive.length - 1; i >= 0; i--) {
    const v = alive[i]
    const y1 = v.until === null ? keyboardY : keyboardY - (now - v.until) * pps
    if (y1 < 0) { alive.splice(i, 1); continue }
    barNote(v.midi - 21, keyboardY - (now - v.since) * pps, y1, v.voice, 0.7, v.until === null ? 1 : 0)
  }

  // Keyboard: whites, shadows of the blacks, blacks.
  let nt = 0, nc = 0
  const put = (x, y, w, h, k, kind) => instKeys.set([x, y, w, h, ...COLOR[voiceOf[k]], squeeze[k], kind, KEYS[k].x], nt++ * 10)
  for (let k = 0; k < 88; k++) if (!KEYS[k].black) put(xOf(KEYS[k].x), keyboardY, KEYS[k].w * width, keyH, k, 0)
  for (let k = 0; k < 88; k++) if (KEYS[k].black) put(xOf(KEYS[k].x), keyboardY, KEYS[k].w * width, keyH * 0.63, k, 1)
  for (let k = 0; k < 88; k++) if (KEYS[k].black) put(xOf(KEYS[k].x), keyboardY - 1, KEYS[k].w * width, keyH * 0.63, k, 2)
  for (let k = 0; k < 88; k++) {
    const f = Math.min(1.25, flash[k] + squeeze[k] * 0.42)
    if (f < 0.03) continue
    const t = KEYS[k]
    instFlashes.set([xOf(t.x + t.w / 2), t.w * width, f, voiceOf[k]], nc++ * 4)
  }

  gpu.draw({
    size: [W, H], keyboardY, keyH, pps, t: free ? clock : pos, clock,
    topY: topY - optional * (topY + 40), c0: cam0, width,
    worldA, worldB, blend, energy, flash: glint, radius, seedVal, colorFlash: colorGlint, waves,
    ribbon: f32(P.ribbon, nf * 6), nRibbon: nf,
    grid: u8(P.grid, FW * FH * 4), lights,
    notes: instNotes.subarray(0, nn * 8), nNotes: nn,
    keys: instKeys.subarray(0, nt * 10), nKeys: nt,
    flashes: instFlashes.subarray(0, nc * 4), nFlashes: nc,
    sparks: f32(P.sparks, N_SPARKS * 8),
  })

  const done = free ? 0 : Math.min(pos / dur, 1)
  bar.firstElementChild.style.width = `${(heard ? done : 0) * 100}%`
  const text = clockText(heard && !free ? Math.min(pos, dur) : 0)
  if (text !== textBar) $("now").textContent = textBar = text
  const tip = !heard ? "" : teach && !free
    ? (target ? `Play the melody: ${LETTER[target.midi % 12]} or click the lit key · streak: ${hits}${missed > 0.2 ? " · almost!" : ""}` : "End of the melody")
    : free
    ? `A S D F G play, W E T Y U are the black keys · Z and X change the octave (now ${octave}) · Shift is the pedal`
    : "Play along: A S D F or click the keys · Space pauses · arrows skip"
  if (tip !== textTip) { $("tip").textContent = textTip = tip; tipSince = clock }
  $("tip").classList.toggle("outside", !free && !teach && clock - tipSince > 9)
}

loadPiece(0)
measure()
setPlaying(false)
requestAnimationFrame(frame)
