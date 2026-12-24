import * as THREE from "three"
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js"
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js"
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js"
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js"
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js"
import { icon, drawIcons } from "./icons.js"
import * as W from "./world.js"
import { factory, COLORS, KINDS } from "./cars.js"
import { assembleScenery } from "./scenery.js"
import { assembleEffects } from "./effects.js"
import { director } from "./camera.js"
import { foley, measure as measureSound } from "./sound.js"
import { depth } from "./focus.js"

const { F, K, L, H } = W
const $ = id => document.getElementById(id)
const screen = $("screen")
const clampTo = (x, a, b) => Math.min(b, Math.max(a, x))

const renderer = new THREE.WebGLRenderer({ canvas: screen, antialias: false, powerPreference: "high-performance" })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.96
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(40, 1, 0.2, 900)
const stage = assembleScenery(renderer, scene)
const effects = assembleEffects(scene)
const cars3d = factory(stage.env)
drawIcons(document)
const dir = director(camera, stage.buildings)
const sound = foley()

const targetRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: devicePixelRatio > 1.4 ? 2 : 4 })
const composer = new EffectComposer(renderer, targetRT)
composer.addPass(new RenderPass(scene, camera))
const dof = depth(renderer, scene, camera)
composer.addPass(dof.pass)
const passSimple = fragmentShader => new ShaderPass({
  uniforms: { tDiffuse: { value: null }, shock: { value: 0 }, slow: { value: 0 }, seed: { value: 0 }, time: { value: 0 }, aspect: { value: 1.6 }, heat: { value: [0, 1, 2].map(() => new THREE.Vector4()) } },
  vertexShader: `varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float shock, slow, seed, time, aspect; uniform vec4 heat[3]; varying vec2 v;\n${fragmentShader}`,
})
// Brightness ceiling before bloom: a tiny reflection must not become a flash that hides the car.
composer.addPass(passSimple(`void main(){
  vec3 c = texture2D(tDiffuse, v).rgb;
  float m = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * min(1.0, 3.0 / max(m, 0.0001)), 1.0);
}`))
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.36, 0.42, 1.35)
composer.addPass(bloom)
composer.addPass(new OutputPass())
const finishing = passSimple(`void main(){
  vec2 d = v - 0.5; float r = dot(d, d);
  vec2 a = d * (shock * 0.0028) * r * 4.0;
  // Hot air: a shimmer of little more than one pixel, only in a small bubble above each fire.
  // xy: center on screen, z: radius (fraction of the height), w: strength. Outside the bubble it is exactly zero.
  float hot = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 e = (v - heat[i].xy) / max(heat[i].z, 0.001); e.x *= aspect;
    float g = max(0.0, 1.0 - dot(e, e));
    hot += heat[i].w * g * g;
  }
  vec2 u = v + vec2(sin(v.y * 190.0 - time * 13.0 + sin(v.x * 70.0) * 2.0), sin(v.x * 160.0 + time * 9.0 + v.y * 40.0)) * 0.0007 * min(hot, 1.0);
  vec3 c = vec3(texture2D(tDiffuse, u - a).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u + a).b);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, vec3(l) * vec3(0.96, 0.98, 1.06), slow * 0.18);
  c = c * c * (3.0 - 2.0 * c) * 0.22 + c * 0.78;
  c *= 1.0 - r * (0.55 + slow * 0.35);
  c += (fract(sin(dot(v * 1000.0 + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;
  gl_FragColor = vec4(c, 1.0);
}`)
composer.addPass(finishing)

// If the GPU cannot keep up (another program using it, a huge screen), the drawing
// shrinks one notch; after a good while with slack, it tries to go back a single time.
let breath = 1, sum = 0, counted = 0, slack = 0, laps = 0
function measureBreath(ms) {
  if (ms > 120) return            // hidden tab, isolated hitch: does not count
  sum += ms
  if (++counted < 45) return
  const average = sum / counted
  sum = counted = 0
  if (average > 21 && breath > 0.72) { breath *= 0.85; slack = 0; resizeAll() }
  else if (average < 17.2 && breath < 1 && laps < 1) {
    if (++slack >= 12) { breath = Math.min(1, breath / 0.85); slack = 0; laps++; resizeAll() }
  } else slack = 0
}
function resizeAll() {
  const w = innerWidth, h = innerHeight
  // A large Retina display goes over 6 million pixels and does not fit in 16 ms: ceiling of 4.4 million.
  const dpr = Math.min(devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(4.4e6 / (w * h)))) * breath
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false)
  composer.setPixelRatio(dpr); composer.setSize(w, h)
  bloom.setSize(w * dpr / 2, h * dpr / 2)
  dof.size(w * dpr, h * dpr)
  stage.size(w * Math.min(dpr, 1.2), h * Math.min(dpr, 1.2))
  camera.aspect = w / h
  camera.fov = w / h < 1 ? 62 : 40
  // With the car panel open, the image slides into what is left beside it.
  if (!document.body.classList.contains("choosing")) camera.clearViewOffset()
  else if (w > 760) camera.setViewOffset(w, h, -140, 0, w, h)
  // On a phone the panel sits on top: the scene moves down.
  else camera.setViewOffset(w, h, 0, -h * 0.17, w, h)
  camera.updateProjectionMatrix()
}
addEventListener("resize", resizeAll)

// --- headlight and taillight halos on the wet asphalt ---
function halo(color) {
  const c = document.createElement("canvas"); c.width = c.height = 128
  const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.35)"); gr.addColorStop(1, "rgba(255,255,255,0)")
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 })
}
const haloF = halo(new THREE.Color(0.05, 0.062, 0.09)), haloT = halo(new THREE.Color(0.11, 0.004, 0.012))
const quadGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)

// --- scenes ---
const middle = Math.PI / 2
const SCENES = {
  crossroads: { cast: 0,
    camera: [0.98, 23, 0.29],
    cars: [[0, -20, 2.2, 0, 21, 0], [2, -2.2, -20, middle, 19, 1], [1, 22, -0.8, Math.PI, 23, 1], [0, 1.6, 26, -middle, 21, 3], [3, -34, 1.6, 0, 22, 0]],
  },
  frontal: { cast: 1, camera: [1.45, 18, 0.2], cars: [[0, -19, 0.15, 0, 21, 0], [1, 19, -0.15, Math.PI, 21, 0]] },
  pileup: { cast: 2,
    camera: [2.1, 24, 0.3],
    cars: [[2, 14, 3.2, 0, 0, 0], [0, 8.2, 3.3, 0, 0, 3], [1, 2.6, 3.0, 0, 0, 2], [0, -3, 3.3, 0, 0, 4], [3, -30, 3.2, 0, 21, 0], [0, -43, 3.0, 0, 27, 1], [2, -54, 3.4, 0, 29, 2]],
    blind: true,
  },
  ramp: { cast: 3,
    camera: [1.75, 24, 0.22],
    blocks: [[-9, 0.55, 0, 3.6, 0.12, 1.9, 0, 0.19, 2]],
    cars: [[1, -36, 0, 0, 25, 1], [0, 0.5, 0, middle, 0, 1], [0, 3.1, 0.3, -middle, 0, 3], [2, 6, -0.2, middle, 0, 0], [0, 8.9, 0.1, -middle, 0, 4], [1, 11.5, 0, middle, 0, 2]],
    blind: true,
  },
  wall: { cast: 4,
    camera: [1.95, 15, 0.21],
    blocks: [[8, 1.1, 0, 0.8, 1.1, 3.6, 0, 0, 1], [9.6, 0.6, 0, 0.8, 0.6, 3.6, 0, 0, 1]],
    cars: [[0, -20, 0, 0, 24, 0]],
  },
  demolition: {
    camera: [0.9, 17, 0.27],
    // A fenced arena, with an opening on each avenue for cars to come in.
    blocks: [-1, 1].flatMap(a => [-1, 1].flatMap(b => [
      [b * 15.5, 0.55, a * 24, 8.5, 0.55, 0.45, 0, 0, 0],
      [a * 24, 0.55, b * 15.5, 8.5, 0.55, 0.45, middle, 0, 0],
    ])),
    // Eight are already launched at the middle: the brawl starts in the first second.
    cars: [[0, -17, -2.6, 0, 17, 0], [2, 18, 2.6, Math.PI, 17, 1], [1, 2.6, -19, middle, 18, 1], [3, -2.6, 22, -middle, 16, 0],
      [0, -14, -14, middle / 2, 14, 2], [2, 14, -14, middle * 1.5, 14, 3], [1, 15, 15, -middle * 1.5, 14, 2], [0, -15, 15, -middle / 2, 14, 4]],
    derby: true,
  },
}
// The roles, in the order of Blood's slots.
const ROLES = [["From the west", "From the north", "From the east", "From the south"], ["Car A", "Car B"], ["The one that hits", "Last in line", "3rd in line", "2nd in line", "1st in line"], ["The one that jumps", "Target 1", "Target 2", "Target 3", "Target 4"], ["Test car"]]
const SILHOUETTES = [
  "M1 9V7l3-1 4-4h8l4 4 6 1v2h-3a2.5 2.5 0 0 0-5 0H10a2.5 2.5 0 0 0-5 0Z",
  "M1 9V7.5l5-1.5 6-3h6l5 3 5 1.5V9h-3a2.5 2.5 0 0 0-5 0H10a2.5 2.5 0 0 0-5 0Z",
  "M1 9V3l2-2h15l4 4 5 1v3h-2a2.5 2.5 0 0 0-5 0H10a2.5 2.5 0 0 0-5 0Z",
  "M1 9V0h17v9h-8a2.5 2.5 0 0 0-5 0ZM19 9V2h5l3 4v3h-1a2.5 2.5 0 0 0-5 0Z",
]
const silhouette = t => t > 3 ? "<b>?</b>" : `<svg viewBox="0 0 28 12"><path d="${SILHOUETTES[t]}"/><circle cx="7.5" cy="9.5" r="1.9"/><circle cx="21.5" cy="9.5" r="1.9"/></svg>`
const masses = [0, 1, 2, 3].map(t => W.mold(t).mass)
const tons = t => t > 3 ? "?" : `${(masses[t] / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} t`
/** What the person chose, per scene; kept until the page closes. */
const choices = []
const choiceOf = n => (choices[n] ??= W.slots(n))
let lottery = 15            // kinds that enter the Derby (one bit per kind)
let waiting = false, seed = 1

const INPUTS = [[-33, -2.6, 0], [33, 2.6, Math.PI], [2.6, -33, middle], [-2.6, 33, -middle]]
const NAMES_COLOR = [
  ["wine", "blue", "white", "green", "black", "cover"], ["red", "yellow", "blue", "green", "orange"],
  ["graphite", "silver", "burgundy", "marine", "olive"], ["red", "blue", "yellow"],
]

// --- state ---
let cars = []          // one per Blood record: cars and cargo crates
let sceneCurrent = "crossroads", kindChosen = 0, kmh = 90, explosions = 2
let slowManual = false, scale = 1, slowUntil = 0, slowForce = 0.16, idleFor = 0, clock = 0
let remainder = 0, frames = [], blow = null, replay = null, impactShown = 0, scoreboardUntil = 0
let nextOneInput = 0, number = 0, scraps = 0
const cost = { ms: 0 }
let noticeUntil = 0
// In the Derby, where the action is: the lens goes to the most violent recent hit.
const action = { x: 0, z: 0, weight: 0, ha: 0 }
function happened(x, z, weight) {
  if (weight > action.weight * (action.ha < 2.2 ? 1.8 : 0.8)) Object.assign(action, { x, z, weight, ha: 0 })
}
function focusDerby(dt, list) {
  action.ha += dt; action.weight *= Math.exp(-dt * 0.9)
  // How much there is to see around a point: cars running or burning, and the recent hit.
  const worth = p => {
    let sum = action.weight * 0.1 * Math.max(0, 1 - Math.hypot(p.x - action.x, p.z - action.z) / 8)
    for (const e of list) sum += Math.max(0, 1 - Math.hypot(p.x - e.x, p.z - e.z) / 9) * (0.3 + Math.min(Math.hypot(e.vx, e.vz), 18) / 7 + (e.state === 1 || e.state === 3 ? 1.2 : 0))
    return sum
  }
  let best = action.target ?? { x: 0, z: 0 }, note = worth(best) * 1.4
  action.since = (action.since ?? 0) + dt
  for (const e of [...list, action]) {
    const n = worth(e)
    if (n > note && (action.since > 1.6 || n > note * 2)) { note = n; best = { x: e.x, z: e.z, fresh: true } }
  }
  if (best.fresh) { action.since = 0; delete best.fresh }
  // The target follows the cars that are in it.
  let sx = 0, sz = 0, sum = 0
  for (const e of list) { const w = Math.max(0, 1 - Math.hypot(best.x - e.x, best.z - e.z) / 7); sx += e.x * w; sz += e.z * w; sum += w }
  if (sum > 0) { const k = 1 - Math.exp(-dt * 3); best = { x: best.x + (sx / sum - best.x) * k, z: best.z + (sz / sum - best.z) * k } }
  action.target = best
  return [{ x: best.x, y: 0.8, z: best.z, weight: 1 }]
}

const CROWDING = 14, SLOTS_DERBY = 10
const vehicles = () => cars.filter(c => !c.box)

function recordCar(i, kind, color) {
  const colorN = color % COLORS[kind].length
  const visual = cars3d.create(kind, COLORS[kind][colorN], i)
  const halos = [new THREE.Mesh(quadGeo, haloF.clone()), new THREE.Mesh(quadGeo, haloT.clone())]
  halos.forEach(h => (h.renderOrder = 3))
  scene.add(visual.obj, ...halos)
  const c = { i, visual, halos, name: `${KINDS[kind]} ${NAMES_COLOR[kind][colorN]}`, num: ++number }
  freshLife(c)
  cars[i] = c
  return c
}
const freshLife = c => Object.assign(c, { smokeTone: 0, wounded: 0, flame: 0, fireHa: 0, leaked: false, stopped: 0, drawn: false, puddle: null })

function freshCar(kind, x, z, ang, vel, color) {
  if (vehicles().length >= CROWDING) return null
  const i = W.car(kind, x, z, ang, vel)
  if (i === 255) return null
  return recordCar(i, kind, color)
}

function adoptBoxes(first, n) {
  for (let i = first; i < first + n; i++) {
    if (cars[i]) continue
    const visual = cars3d.box()
    scene.add(visual.obj)
    cars[i] = { i, visual, box: true, halos: [] }
  }
}

function discard(c) { scene.remove(c.visual.obj, ...c.halos); c.visual.dispose(); c.halos.forEach(h => h.material.dispose()) }

/**
 * Builds the scene and waits, stopped: only "Start" (button or Enter) sets the cars moving.
 * `collapse` leaves the panel as it is (Repeat does not reopen the setup).
 */
function load(name, { collapse = false } = {}) {
  if (replay) finishReplay()
  // Rebuilding the same scene does not take the camera from your hand: Free stays where it is, Follow and Hood on the same car.
  const same = name === sceneCurrent && cars.length > 0
  sceneCurrent = name
  const def = SCENES[name]
  cars.forEach(discard)
  cars = []
  W.zero(); W.adjust(explosions, def.derby); effects.clear(); stage.clearBlocks(); sound.hush()
  for (const b of def.blocks ?? []) { W.block(...b); stage.drawBlock(...b) }
  number = 0; scraps = 0; nextOneInput = 0; noticeUntil = 0
  spots.length = 0; skid = 0
  if (def.derby) {
    // The ones already launched at the middle, with kinds drawn at random; they leave at the start.
    def.cars.forEach(([, x, z, ang, vel, color], i) => {
      const c = freshCar(W.rollKind(lottery, seed * 17 + i), x, z, ang, 0, color)
      if (c) F()[L.M_CARS + c.i * L.CAR_F + 28] = vel
    })
  } else {
    for (const v of W.assemble(def.cast, choiceOf(def.cast), seed)) recordCar(v.car, v.kind, v.color)
  }
  waiting = true
  if (same && dir.state.mode !== "auto") dir.again()
  else dir.restart(...def.camera)
  dir.state.minDist = def.derby ? 13.5 : 12
  dir.state.minEl = def.derby ? 0.25 : 0.26
  Object.assign(action, { x: 0, z: 0, weight: 8, ha: 0, since: 0, target: null })
  frames = []; blow = null; remainder = 0; slowUntil = 0; idleFor = 0; scale = slowManual ? 0.18 : 1; scoreboardUntil = 0; impactShown = 0
  $("derby").classList.toggle("visible", !!def.derby && !waiting)
  $("list").textContent = ""
  for (const b of $("scenes").children) b.setAttribute("aria-pressed", b.dataset.scene === name)
  icon($("prepic"), name)
  $("prepName").textContent = $("scenes").querySelector(`[data-scene="${name}"] span`).textContent
  changeDrag(false)
  panel(collapse ? document.body.classList.contains("choosing") : true)
}
function startNow() {
  if (!waiting) return
  W.startNow()
  waiting = false
  idleFor = 0
  $("derby").classList.toggle("visible", !!SCENES[sceneCurrent].derby)
  panel(false)
}

/** Frames every participant (and the wall or ramp) in the space left by the panel. */
function startView() {
  const def = SCENES[sceneCurrent], az = def.camera[0]
  const points = vehicles().map(c => info(c.i))
  if (!def.derby) for (const b of def.blocks ?? []) points.push({ x: b[0], z: b[2] })
  const xs = points.map(p => p.x), zs = points.map(p => p.z)
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2
  // How much it spreads from one side of the screen to the other, and how much in depth.
  const side = Math.max(...points.map(p => Math.abs((p.x - x) * Math.sin(az) - (p.z - z) * Math.cos(az))))
  const depth = Math.max(...points.map(p => Math.abs((p.x - x) * Math.cos(az) + (p.z - z) * Math.sin(az))))
  const open = Math.tan(camera.fov * Math.PI / 360) * camera.aspect * (camera.aspect > 1 ? 0.68 : 0.85)
  return { x, z, az, el: 0.42, dist: clampTo((side + 3.5) / open + depth * 0.6, 13, 85) }
}

// --- "Cars in this scene" ---
function panel(isOpen = !document.body.classList.contains("choosing")) {
  document.body.classList.toggle("choosing", isOpen)
  document.body.classList.toggle("waiting", waiting)
  resizeAll()
  if (!isOpen) return
  const def = SCENES[sceneCurrent]
  if (def.derby) {
    $("slots").innerHTML = `<p>Vehicles in the draw:</p><div class="kinds">${[0, 1, 2, 3].map(t => `<button data-lottery="${t}" aria-pressed="${!!(lottery & (1 << t))}" title="${KINDS[t]}">${silhouette(t)}<small>${KINDS[t]}</small></button>`).join("")}</div>`
    return
  }
  $("slots").innerHTML = choiceOf(def.cast).map((v, i) => {
    const color = v.kind < 4 ? `#${new THREE.Color(COLORS[v.kind][v.color % COLORS[v.kind].length]).getHexString()}` : "transparent"
    return `<div class="slot" data-slot="${i}"><h3>${ROLES[def.cast][i]}<small>${v.kind < 4 ? `${KINDS[v.kind]} · ${tons(v.kind)}` : "Surprise"}</small></h3>
      <div class="kinds">${[0, 1, 2, 3, 4].map(t => `<button data-kind="${t}" aria-pressed="${v.kind === t}" title="${t < 4 ? `${KINDS[t]}, ${tons(t)}` : "Surprise"}">${silhouette(t)}</button>`).join("")}<button class="color" data-color title="Change color" style="--color:${color}"></button></div>
      ${v.kmh > 0 ? `<label class="vel"><input type="range" min="30" max="180" step="5" value="${v.kmh}"><output>${v.kmh} km/h</output></label>` : ""}</div>`
  }).join("")
}
/** A slot changed: the cars come back stopped, already with the new model. */
function reassemble() {
  seed++
  load(sceneCurrent)
}
$("slots").addEventListener("click", e => {
  const b = e.target.closest("button")
  if (!b) return
  if (b.dataset.lottery !== undefined) {
    const bit = 1 << Number(b.dataset.lottery)
    if (lottery !== bit) lottery ^= bit
    return reassemble()
  }
  const v = choiceOf(SCENES[sceneCurrent].cast)[Number(b.closest(".slot").dataset.slot)]
  if (b.dataset.kind !== undefined) v.kind = Number(b.dataset.kind)
  else v.color = (v.color + 1) % (COLORS[v.kind]?.length ?? 1)
  reassemble()
})
$("slots").addEventListener("input", e => { e.target.nextElementSibling.textContent = `${e.target.value} km/h` })
$("slots").addEventListener("change", e => {
  choiceOf(SCENES[sceneCurrent].cast)[Number(e.target.closest(".slot").dataset.slot)].kmh = Number(e.target.value)
  e.target.blur()
  reassemble()
})
$("startBtn").onclick = startNow
// Reopening the setup with the scene already running puts everyone back in place.
$("prepare").onclick = () => (waiting ? panel(true) : load(sceneCurrent))

// --- reading the world ---
/** Uneven head-on: an angle that looks from the light car's side, so the heavy one does not hide it. */
function sideLight() {
  const [a, b] = vehicles()
  if (!a || !b) return null
  const [heavy, lightweight] = masses[a.visual.kind] > masses[b.visual.kind] ? [a, b] : [b, a]
  if (masses[heavy.visual.kind] < 2 * masses[lightweight.visual.kind]) return null
  const p = info(heavy.i), l = info(lightweight.i)
  return Math.atan2(l.z - p.z, l.x - p.x)
}
const cut = (x, y, z, vx, vz) => dir.cut(x, y, z, vx, vz, sceneCurrent === "frontal" ? sideLight() : null)
const info = i => {
  const m = F(), k = K(), f = L.M_CARS + i * L.CAR_F, q = L.K_CARS + i * L.CAR_K
  return {
    x: (m[f] + m[f + 3]) / 2, y: (m[f + 1] + m[f + 4]) / 2, z: (m[f + 2] + m[f + 5]) / 2, vx: m[f + 11], vz: m[f + 12], fx: m[f + 13], fz: m[f + 14],
    v: m[f + 19], damage: m[f + 7], direction: m[f + 10], state: k[q + 7], glasses: k[q + 8], loose: k[q + 9], node0: k[q + 1], bodywork: k[q + 10], engine: k[q + 13],
  }
}
const node = (i, output) => { const m = F(), p = L.M_NODES + i * L.NODE_F; output.set(m[p], m[p + 1], m[p + 2]); return output }
/** Hot point: always returns the node's current position, so the fire moves with the piece. */
const liveNode = i => () => { const m = F(), p = L.M_NODES + i * L.NODE_F; return [m[p], m[p + 1], m[p + 2], m[p + 3], m[p + 5]] }

// --- slow motion ---
function makeSlow(seconds, force = 0.16, urgent = false) {
  if (replay || (clock < idleFor && !urgent)) return
  if (SCENES[sceneCurrent].derby && !urgent) return
  if (clock >= slowUntil) slowForce = force
  slowUntil = Math.max(slowUntil, clock + seconds)
  idleFor = slowUntil + 2.2
}
/** Foresees the hit a fraction of a second early, so slow motion catches the first touch. */
function foresee() {
  if (clock < idleFor || SCENES[sceneCurrent].derby) return
  const l = vehicles().map(c => info(c.i))
  for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
    const dx = l[b].x - l[a].x, dz = l[b].z - l[a].z, d = Math.hypot(dx, dz)
    const approach = -((l[b].vx - l[a].vx) * dx + (l[b].vz - l[a].vz) * dz) / d
    if (approach > 9 && d - 4.1 < approach * 0.07 && d > 2.5 && Math.abs(l[a].y - l[b].y) < 1.6) {
      makeSlow(blow ? 1.7 : 2.6)
      cut((l[a].x + l[b].x) / 2, 0.8, (l[a].z + l[b].z) / 2, l[b].vx - l[a].vx, l[b].vz - l[a].vz)
      return
    }
  }
  const m = F()
  for (let i = 0; i < K()[4]; i++) {
    const p = L.M_BLOCKS + i * L.BLOCK_F
    if (m[p + 4] < 0.5) continue
    for (const c of l) {
      const dx = m[p] - c.x, dz = m[p + 2] - c.z, d = Math.hypot(dx, dz)
      const v = (c.vx * dx + c.vz * dz) / d
      if (v > 9 && d - 3 < v * 0.08) { makeSlow(1.7); cut(c.x + dx * 0.7, 0.8, c.z + dz * 0.7, c.vx, c.vz); return }
    }
  }
}

/** What may end up in front of the lens; the truck is long and weighs more. */
const obstacles = outside => vehicles().filter(o => o !== outside).flatMap(o => {
  const e = info(o.i)
  if (o.visual.kind !== 3) return [{ x: e.x, z: e.z, radius: 2.6 }]
  return [-2.6, 0, 2.6].map(d => ({ x: e.x + e.fx * d, z: e.z + e.fz * d, radius: 3 }))
})

// --- physics events become spectacle ---
function react(ev, live) {
  if (ev.kind === 7) { adoptBoxes(ev.a, ev.b); sound.hit(8, scale); return }
  const c = cars[ev.a]
  const e = c ? info(c.i) : null
  if (!e) return
  if (ev.kind === 1) {
    const f = ev.force
    if (f < 3.5) return
    if (live && f > 6) happened(ev.x, ev.z, f)
    const n = Math.min(30, f * f * 0.1) | 0
    effects.spark(ev.x, Math.max(0.1, ev.y), ev.z, e.vx * 0.5, 1.5, e.vz * 0.5, n, f * 0.3)
    if (f > 7) {
      effects.dust(ev.x, ev.y, ev.z, e.vx, e.vz, Math.min(6, f * 0.25) | 0, 0.75, 0.14, 0.16)
      effects.rubble(ev.x, ev.y, ev.z, Math.min(22, f) | 0, f * 0.22)
      dir.shake(Math.min(0.7, f * 0.028))
      sound.hit(f, scale)
    }
    if (live && f > 9) {
      makeSlow(1.5)
      cut(ev.x, ev.y, ev.z, e.vx || e.fx, e.vz || e.fz)
      // Keeps the strongest moment for the replay.
      // The replay holds 8 s of tape: it keeps the strongest blow that still fits in it.
      if (!blow || F()[0] - blow.time > 7 || f > blow.force) blow = { time: F()[0], when: clock, force: f, x: ev.x, y: ev.y, z: ev.z, az: Math.atan2(e.fz, e.fx) + Math.PI / 2, car: c.i }
    }
    const v = Math.round(f * 3.6)
    if (f > 6 && (clock > scoreboardUntil || v > impactShown)) { impactShown = v; scoreboardUntil = clock + 2.6; $("kmh").textContent = v }
  } else if (ev.kind === 2) {
    effects.shard(ev.x, ev.y, ev.z, e.vx, e.vz, 110)
    sound.glass(scale)
  } else if (ev.kind === 3) {
    effects.spark(ev.x, ev.y, ev.z, e.vx * 0.4, 2, e.vz * 0.4, 24, 4)
    effects.rubble(ev.x, ev.y, ev.z, 6, 3)
  } else if (ev.kind === 4) {
    effects.dust(ev.x, ev.y, ev.z, 0, 0, 4, 0.9, 0.1, 0.22)
    sound.fire(scale)
  } else if (ev.kind === 5) {
    effects.explosion(ev.x, ev.y, ev.z, 1.35)
    // The lens goes to the explosion, with the whole fireball in frame.
    if (live) {
      happened(ev.x, ev.z, 80)
      const x = ev.x, y = ev.y + 0.8, z = ev.z
      dir.stage(() => ({ x, y, z }), { dist: 17, el: SCENES[sceneCurrent].derby ? 0.33 : 0.21, dur: 3.6, arena: SCENES[sceneCurrent].derby }, () => obstacles(c))
    }
    dir.shake(1.2)
    sound.explosion(scale)
    if (live) {
      makeSlow(1.9, 0.24, true)
      if (!blow || F()[0] - blow.time > 7) blow = { time: F()[0], when: clock, force: 24, x: ev.x, y: ev.y, z: ev.z, az: Math.atan2(e.fz, e.fx) + Math.PI / 2, car: c.i }
    }
  } else if (ev.kind === 6) {
    c.leaked = true
    effects.spark(ev.x, 0.2, ev.z, e.vx * 0.2, 1, e.vz * 0.2, 20, 2)
    // The car with the fuse is the star: after the slow-motion dent, the lens goes to it.
    if (live && F()[5] === c.i + 1 && !SCENES[sceneCurrent].derby) {
      dir.stage(() => info(c.i), { dist: 12, el: 0.22, dur: 9, wait: 1.9 }, () => obstacles(c))
    }
    if (live) notice(`${c.name}: pierced tank, leaking fuel.`)
  }
}
const notice = text => { noticeUntil = clock + 4; $("info").textContent = text }

// --- a car on fire: columns tied to the engine, the windows and the ground ---
// [station (from the engine or the cab), side 0..2, width, height, delay]
const SPOTS_ENGINE = [[0, 1, 1.9, 1.05, 0], [0, 0, 0.9, 1.35, 0.25], [0, 2, 1.0, 1.1, 0.45], [-1, 1, 1.1, 1.75, 0.1], [-1, 2, 0.7, 0.8, 0.9], [1, 1, 0.9, 0.7, 0.6]]
const SPOTS_CAB = [[0, 0, 0.95, 1.3, 1.0], [0, 2, 0.95, 1.15, 1.2], [1, 1, 1.5, 1.65, 1.5], [2, 0, 0.8, 1.0, 1.9], [2, 2, 0.85, 1.25, 1.7]]
function burn(c, e, md) {
  const m = F(), exploded = e.state === 2
  const force = exploded ? clampTo(1.25 - c.fireHa * 0.03, 0.7, 1.25) : clampTo(0.55 + c.fireHa * 0.28, 0, 1)
  // On the truck the fire stays at the engine and the cab; the box sits above the waist and the flame would float beside it.
  const truck = c.visual.kind === 3
  const light = (s, col, width, alt, delay, scale) => {
    const age = clampTo((c.fireHa - (exploded ? 0 : delay * 0.5)) * 3, 0, 1)
    if (age <= 0) return
    const est = clampTo(s, 0, md.n - 1), n = e.node0 + est * 6 + col * 2 + 1, p = L.M_NODES + n * L.NODE_F
    // A piece torn off or stretched far from the body does not catch fire: the flame would look loose in the air.
    const q = L.M_NODES + (e.node0 + (est > 0 ? est - 1 : est + 1) * 6 + col * 2 + 1) * L.NODE_F
    if (Math.hypot(m[p] - m[q], m[p + 1] - m[q + 1], m[p + 2] - m[q + 2]) > 1.5 || m[p + 1] > e.y + 1.5 || Math.hypot(m[p] - e.x, m[p + 2] - e.z) > (truck ? 4.2 : 2.7)) return
    // The base sits slightly inside the bodywork: the fire comes from inside the car.
    effects.flame(m[p], Math.max(0.05, m[p + 1] - 0.32), m[p + 2], width * scale, alt * scale * force, (n * 0.137) % 1, age, m[p + 3], m[p + 5])
  }
  const engine = md.n - 2
  for (const [ds, col, width, alt, delay] of SPOTS_ENGINE) light(engine + ds, col, width, alt, delay, exploded ? 1.25 : 1)
  for (const [ds, col, width, alt, delay] of SPOTS_CAB) light((truck ? md.n - 3 : md.r0) + ds, col, width, alt, delay, exploded ? 1.35 : 0.95)
  if (exploded) for (let s = truck ? md.n - 3 : 1; s < md.n - 1; s += 2) light(s, 1, 1.7, 1.4, 0, 1)
  // Spilled gasoline burns close to the ground.
  if (c.puddle && c.fireHa < 12) {
    for (let i = 0; i < 6; i++) effects.flame(c.puddle.x + Math.cos(i * 2.4) * (0.15 + i * 0.1), 0, c.puddle.z + Math.sin(i * 2.4) * (0.1 + i * 0.08), 1.1, 0.35 + (i % 3) * 0.1, i * 0.31, clampTo((12 - c.fireHa) * 0.4, 0, 1) * clampTo(c.fireHa * 1.5, 0, 1))
  }
  spots.push({ x: e.x, y: e.y, z: e.z, force: force * clampTo(c.fireHa * 2, 0.2, 1) })
}
/** The fire lights go to the blazes closest to the lens. */
const spots = []
function lightLumes() {
  spots.sort((a, b) => Math.hypot(a.x - camera.position.x, a.z - camera.position.z) - Math.hypot(b.x - camera.position.x, b.z - camera.position.z))
  for (let i = 0; i < 3; i++) {
    const f = spots[i]
    if (!f) { effects.lume(i, 0, -100, 0, 0); continue }
    const dx = camera.position.x - f.x, dz = camera.position.z - f.z, d = Math.hypot(dx, dz) || 1
    effects.lume(i, f.x + dx / d * 1.1, f.y + 0.3, f.z + dz / d * 1.1, f.force)
  }
}
function airHot() {
  finishing.uniforms.aspect.value = camera.aspect
  finishing.uniforms.heat.value.forEach((u, i) => {
    const f = spots[i]
    if (!f) return u.set(0, 0, 0, 0)
    v2.set(f.x, f.y + 1.7, f.z).project(camera)
    const d = camera.position.distanceTo(v1.set(f.x, f.y, f.z))
    const radius = Math.min(0.07, 0.7 / (2 * d * Math.tan(camera.fov * Math.PI / 360)))
    if (v2.z >= 1) return u.set(0, 0, 0, 0)
    u.set((v2.x + 1) / 2, (v2.y + 1) / 2, radius, Math.min(1, f.force))
  })
}

// --- fire, smoke, marks and scraping, on every simulated frame ---
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3()
let skid = 0
function continuous(dt) {
  skid = 0
  if (dt <= 0) return
  spots.length = 0
  const m = F()
  for (const c of cars) {
    if (c.box) continue
    const e = info(c.i), md = c.visual.md.m
    const nl = e.bodywork, est = md.n - 2
    const blazing = e.state === 1 || e.state === 2
    c.fireHa = blazing ? c.fireHa + dt : 0
    if (e.state > 0 || e.damage > 45000) {
      const engine = node(e.node0 + est * 6 + 3, v1)
      c.wounded += dt
      // For the first second or so, only a thread of smoke: the dent has to be seen.
      c.smokeTone += dt * (!blazing && c.wounded < 1.4 ? 0.8 : blazing ? 11 : e.state === 3 ? 2 : e.state === 4 ? 6 : 4)
      while (c.smokeTone >= 1) { c.smokeTone--; effects.smokeTone(engine.x, engine.y + (blazing ? 1.0 : 0), engine.z, blazing ? 1 : 0.55) }
    }
    if (e.state === 3 || c.leaked) {
      const tank = e.node0 + (c.visual.kind === 3 ? 4 : 1) * 6 + 2
      const p = L.M_NODES + tank * L.NODE_F
      if (!c.puddle && e.state === 3) c.puddle = { x: m[p], z: m[p + 2] }
      if (c.puddle) {
        effects.puddle(c.i + "-" + c.num, c.puddle.x, c.puddle.z, e.state === 3 ? dt : 0)
        if (e.state === 3 && Math.random() < dt * 14) effects.spark(m[p], Math.max(0.05, m[p + 1] - 0.1), m[p + 2], 0, -0.5, 0, 1, 0.2)
      }
    }
    if (blazing) burn(c, e, md)
    // Skidding tires: sideways speed, or a locked wheel.
    for (let r = 0; r < 4; r++) {
      const p = L.M_NODES + (e.node0 + nl + r) * L.NODE_F
      const id = c.i * 4 + r
      if (m[p + 1] > m[p + 7] + 0.07) { effects.letGo(id); continue }
      const side = Math.abs(m[p + 3] * -e.fz + m[p + 5] * e.fx), v = Math.hypot(m[p + 3], m[p + 5])
      const slip = e.engine === 1 ? side : v
      if (slip > 2.2) {
        effects.mark(id, m[p], m[p + 2], c.visual.kind === 3 ? 0.42 : 0.24, Math.min(0.5, slip * 0.06))
        skid += slip * 0.006
        if (Math.random() < dt * slip * 1.6) effects.dust(m[p], 0.15, m[p + 2], m[p + 3], m[p + 5], 1, 1, 0.2, 0.2)
      } else effects.letGo(id)
    }
    // Metal (or a loose piece) dragging on the ground gives off a fan of sparks.
    for (let i = 0; i < nl + 40; i += 2) {
      if (i >= nl && i < nl + 4) continue
      const n = e.node0 + i
      if (n >= K()[1]) break
      const p = L.M_NODES + n * L.NODE_F
      if (m[p + 1] < 0.12) {
        const v = Math.hypot(m[p + 3], m[p + 5])
        if (v > 2.5 && Math.random() < dt * v * 2) effects.spark(m[p], 0.05, m[p + 2], m[p + 3] * 0.75, 0.9, m[p + 5] * 0.75, 3, 1.4)
      }
    }
  }
}

// --- drawing the cars ---
const axisF = new THREE.Vector3(), axisU = new THREE.Vector3(), axisR = new THREE.Vector3(), base = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion()
const AXIS_Y = new THREE.Vector3(0, 1, 0), AXIS_X = new THREE.Vector3(1, 0, 0), nodesBox = new Float32Array(24)
let movingCount = 0
function drawCars(dt) {
  let now = 0
  for (const c of cars) {
    const e = info(c.i)
    const m = F()
    // A stopped car does not change shape: rebuilds the mesh only now and then.
    let stir = 0
    for (let n = e.node0; n < e.node0 + e.bodywork; n++) { const p = L.M_NODES + n * L.NODE_F; stir = Math.max(stir, m[p + 3] * m[p + 3] + m[p + 4] * m[p + 4] + m[p + 5] * m[p + 5]) }
    const moving = stir > 0.02
    if (c.box) {
      // In the replay, a crate that had not left the box yet does not exist.
      c.visual.obj.visible = !replay || c.i < replay.cars
      if (moving || replay || !c.drawn) {
        for (let n = 0; n < 8; n++) { node(e.node0 + n, v1); nodesBox.set([v1.x, v1.y, v1.z], n * 3) }
        c.visual.refresh(nodesBox); c.drawn = true
      }
      continue
    }
    if (moving) now++
    const vis = c.visual, md = vis.md.m
    // Many cars moving at once: half per frame.
    const rebuild = (moving && (movingCount <= 4 || (frameN + c.i) % 2 === 0)) || replay || (frameN + c.i * 5) % 40 === 0 || !c.drawn
    if (rebuild) { vis.refresh(e.node0); c.drawn = true }
    // Doors and cargo on the same frame as the bodywork, so they do not come apart from it.
    if (rebuild || !moving) vis.cargo?.refresh(m, L.M_CARGO + c.i * L.CARGO_F)
    vis.panes(e.glasses)
    // The car's basis from the floor and the waist.
    const s0 = 2, s1 = md.n - 3
    node(e.node0 + s1 * 6 + 2, axisF).sub(node(e.node0 + s0 * 6 + 2, v1)).normalize()
    node(e.node0 + 3 * 6 + 3, axisU).sub(node(e.node0 + 3 * 6 + 2, v1))
    axisR.crossVectors(axisF, axisU).normalize(); axisU.crossVectors(axisR, axisF)
    qa.setFromRotationMatrix(base.makeBasis(axisF, axisU, axisR))
    for (let r = 0; r < 4; r++) {
      const wheel = vis.wheels[r], n = e.node0 + e.bodywork + r
      node(n, wheel.group.position)
      const p = L.M_NODES + n * L.NODE_F
      const letGo = e.loose & (1 << (6 + r))
      const rv = letGo ? Math.hypot(m[p + 3], m[p + 5]) : m[p + 3] * e.fx + m[p + 5] * e.fz
      wheel.ang -= rv / md.radius * dt
      if (!letGo) {
        wheel.group.quaternion.copy(qa)
        if (r < 2) wheel.group.quaternion.multiply(qb.setFromAxisAngle(AXIS_Y, -e.direction))
      } else if (rv < 2.5 && m[p + 1] < md.radius + 0.08) {
        // A loose wheel loses momentum and lies down on the ground.
        const lying = qb.setFromAxisAngle(AXIS_X, r % 2 ? -Math.PI / 2 : Math.PI / 2)
        wheel.group.quaternion.slerp(lying, Math.min(1, dt * 2.5))
        const flat = Math.min(1, Math.abs(wheel.group.quaternion.dot(lying)) ** 24)
        wheel.group.position.y -= (md.radius - 0.13) * flat
      }
      wheel.turn.rotation.z = wheel.ang
    }
    // Lights flicker when dented and go out in the explosion; soot grows with the fire.
    const p = vis.own, dead = e.state === 2
    vis.soot.howMuch.value = dead ? Math.min(1, 0.55 + c.fireHa * 0.4) : e.state === 1 ? Math.min(0.55, c.fireHa * 0.07) : e.state === 4 ? 0.55 : 0
    vis.front.value.set(e.fx, 0, e.fz)
    const failure = e.damage > 30000 ? (Math.random() < 0.55 ? 0.08 : 0.7) : 1
    const erased = dead || e.state === 4
    p.headlight.emissiveIntensity = erased ? 0 : 1.5 * failure
    p.taillight.emissiveIntensity = erased ? 0 : 2.4 * (e.engine === 1 ? 1 : 1.7) * (e.damage > 60000 ? failure : 1)
    const halfC = -md.x[0]
    c.halos.forEach((h, i) => {
      const d = i ? -halfC - 0.9 : halfC + 3.0
      h.position.set(e.x + e.fx * d, 0.02, e.z + e.fz * d)
      h.rotation.y = -Math.atan2(e.fz, e.fx)
      h.scale.set(i ? 2.6 : 7.5, 1, i ? 2.8 : 3.6)
      h.material.opacity = erased || e.y > 2.5 || axisU.y < 0.7 ? 0 : i ? 1 : failure
    })
  }
  movingCount = now
}

// --- Derby: cars never stop arriving, and the scoreboard counts the damage ---
function derby(dt) {
  if (replay) return
  const vs = vehicles()
  for (const c of vs) {
    const e = info(c.i)
    c.stopped = e.engine !== 1 && Math.hypot(e.vx, e.vz) < 1.5 ? c.stopped + dt : 0
  }
  nextOneInput -= dt
  if (nextOneInput > 0) return
  nextOneInput = 0.5
  const positions = vs.map(c => info(c.i))
  const freeOnes = INPUTS.filter(([x, z]) => positions.every(e => Math.hypot(e.x - x, e.z - z) > 11))
  if (!freeOnes.length) return
  const [x, z, ang] = freeOnes[Math.floor(Math.random() * freeOnes.length)]
  if (vs.length < SLOTS_DERBY) {
    freshCar(W.rollKind(lottery, seed * 31 + vs.length + number), x, z, ang, 17, vs.length)
  } else {
    // No slot: the oldest wreck leaves and its place comes back as a new car.
    const old = vs.filter(c => c.stopped > 6).sort((a, b) => b.stopped - a.stopped)[0]
    if (!old) return
    W.recycle(old.i, x, z, ang, 17)
    scraps++
    freshLife(old); old.num = ++number
    old.visual.panes(0)
    for (const r of old.visual.wheels) r.group.quaternion.identity()
  }
  nextOneInput = 1.1
}

function scoreboardDerby() {
  const lines = vehicles().map(c => {
    const e = info(c.i)
    return { c, points: Math.round(e.damage / 1000), alive: e.engine === 1 && e.state === 0, state: e.state, whole: clampTo(1 - e.damage / 260000, 0, 1) }
  }).sort((a, b) => b.points - a.points)
  $("scraps").textContent = scraps
  $("list").innerHTML = lines.map(l => {
    const situation = l.state === 2 ? "didExplode" : l.state === 1 ? "fire" : l.state === 3 ? "leak" : l.alive ? "" : "scrap"
    return `<li class="${l.alive ? "" : "outside"}"><i style="background:#${l.c.visual.color.getHexString()}"></i><span>${l.c.num}. ${l.c.name}<small>${situation}</small></span><b>${l.points}</b><em style="width:${Math.round(l.whole * 100)}%"></em></li>`
  }).join("")
}

// --- replay ---
function record(events) {
  const t = F()[0]
  const ult = frames.at(-1)
  if (ult && t - ult.t < 1 / 120) { ult.ev.push(...events); return }
  const nn = W.nNodes(), m = F(), nodes = new Float32Array(nn * 7)
  for (let i = 0; i < nn; i++) { const p = L.M_NODES + i * L.NODE_F; for (let j = 0; j < 6; j++) nodes[i * 7 + j] = m[p + j]; nodes[i * 7 + 6] = m[p + 8] }
  const n = W.nCars()
  frames.push({
    t, nodes, ev: [...events],
    cargo: m.slice(L.M_CARGO, L.M_CARGO + n * L.CARGO_F),
    cars: m.slice(L.M_CARS, L.M_CARS + n * L.CAR_F), integers: K().slice(L.K_CARS, L.K_CARS + n * L.CAR_K),
  })
  if (frames.length > 960) frames.shift()
}
/** Writes instant `t` into the world, blending the two neighboring frames. */
function apply(i, t) {
  const a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)]
  const w = b.t > a.t ? clampTo((t - a.t) / (b.t - a.t), 0, 1) : 0
  const m = F(), k = K()
  for (let n = 0; n < a.nodes.length / 7; n++) {
    const p = L.M_NODES + n * L.NODE_F
    for (let j = 0; j < 6; j++) m[p + j] = a.nodes[n * 7 + j] + (b.nodes[n * 7 + j] - a.nodes[n * 7 + j]) * w
    m[p + 8] = a.nodes[n * 7 + 6]
  }
  m.set(a.cars, L.M_CARS); k.set(a.integers, L.K_CARS); m.set(a.cargo, L.M_CARGO)
  // The box moves with the nodes: without this the doors lag one frame behind the truck.
  // The first four fields are states; when they change, only the basis and the hinges are blended.
  for (let c = 0; c < a.cargo.length; c += L.CARGO_F) {
    const equal = [0, 1, 2, 3].every(j => a.cargo[c + j] === b.cargo[c + j])
    for (let j = equal ? 4 : 11; j < (equal ? L.CARGO_F : 26); j++) m[L.M_CARGO + c + j] = a.cargo[c + j] + (b.cargo[c + j] - a.cargo[c + j]) * w
  }
  replay.cars = a.cars.length / L.CAR_F
}

// Three takes of the same moment: [from, to, speed, camera(progress) → {az, el, dist, fov, focus}]
const TAKES = [
  [-0.5, 0.22, 0.17, p => ({ az: 0.15 * p, el: 0.07, dist: 10 - p * 2, fov: 34, focus: 0.55 })],
  [-0.1, 0.42, 0.09, p => ({ az: 2.25 + 0.3 * p, el: 0.27 + 0.05 * p, dist: 8 + p, fov: 32, focus: 1 })],
  [0.05, 1.9, 0.38, p => ({ az: -1.2 + 1.3 * p, el: 0.46 - 0.12 * p, dist: 12 + p * 3, fov: 42, focus: 0.45 })],
]
function beginReplay() {
  if (replay || frames.length < 30) return
  const last = frames.at(-1).t
  const target = blow && blow.time > frames[0].t ? blow : { time: last - 1.5, x: info(0).x, y: 1, z: info(0).z, az: dir.state.az, car: 0 }
  replay = { target, mem: F().slice(), memK: K().slice(), n: -1, i: 0, t: 0, end: 0, center: new THREE.Vector3(target.x, Math.max(0.8, target.y), target.z), fov: camera.fov }
  slowUntil = 0
  document.body.classList.add("replay")
  closeSettings()
  changeDrag(false)
  markPause()
  take(0)
}
function take(n) {
  if (n >= TAKES.length) return finishReplay()
  const [from, to] = TAKES[n]
  replay.n = n
  replay.t = Math.max(frames[0].t, replay.target.time + from)
  replay.end = Math.min(frames.at(-1).t, replay.target.time + to)
  replay.beginning = replay.t
  replay.i = Math.max(0, frames.findIndex(q => q.t >= replay.t) - 1)
  effects.clear(true)
  $("badge").textContent = `REPLAY  ${n + 1}/${TAKES.length}`
}
function frameReplay(dt) {
  const dtYes = replay.paused ? 0 : dt * TAKES[replay.n][2]
  replay.t += dtYes
  while (replay.i < frames.length - 2 && frames[replay.i + 1].t <= replay.t) {
    replay.i++
    for (const ev of frames[replay.i].ev) react(ev, false)
  }
  apply(replay.i, replay.t)
  if (replay.t >= replay.end) take(replay.n + 1)
  return dtYes
}
const targetR = new THREE.Vector3()
function cameraReplay() {
  const p = clampTo((replay.t - replay.beginning) / Math.max(0.01, replay.end - replay.beginning), 0, 1)
  const c = TAKES[replay.n][3](p)
  // Aims between the point of impact and the car that hit.
  const e = info(replay.target.car)
  targetR.set(e.x, Math.max(0.8, e.y), e.z)
  if (Math.hypot(e.x - replay.center.x, e.z - replay.center.z) < 6) targetR.lerp(replay.center, replay.n === 2 ? 0.2 : 0.55)
  const az = replay.target.az + c.az
  camera.position.set(targetR.x + Math.cos(az) * Math.cos(c.el) * c.dist, Math.max(0.35, targetR.y + Math.sin(c.el) * c.dist), targetR.z + Math.sin(az) * Math.cos(c.el) * c.dist)
  // A lens leaning on a car rises until it is out of it.
  for (const o of vehicles()) {
    const i = info(o.i), d = Math.hypot(i.x - camera.position.x, i.z - camera.position.z)
    if (d < 4.6) camera.position.y = Math.max(camera.position.y, clampTo((4.6 - d) / 1.2, 0, 1) * (i.y + 2.2))
  }
  dir.state.pos.copy(camera.position)
  camera.lookAt(targetR)
  if (camera.fov !== c.fov) { camera.fov = c.fov; camera.updateProjectionMatrix() }
  dof.measure(camera.position.distanceTo(targetR), c.focus, effects.transparents)
  return targetR
}
function finishReplay() {
  if (!replay) return
  F().set(replay.mem); K().set(replay.memK)
  // With the camera in hand, changing lenses must not change the framing.
  if (dir.state.mode !== "auto") {
    const k = Math.tan(camera.fov * Math.PI / 360) / Math.tan(replay.fov * Math.PI / 360)
    dir.state.dist *= k; dir.state.wantDist *= k
  }
  camera.fov = replay.fov; camera.updateProjectionMatrix()
  replay = null
  spots.length = 0
  dof.pass.enabled = false
  effects.clear(false)
  for (const c of cars) { c.drawn = false; c.puddle = null }
  spots.length = 0
  document.body.classList.remove("replay")
}

// --- aim and input ---
const radius = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const onGround = e => {
  ndc.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)
  radius.setFromCamera(ndc, camera)
  const p = radius.ray.intersectPlane(plane, new THREE.Vector3())
  return p && p.length() < 75 ? p : null
}
/** Dashed arrow on the asphalt: the path the car will take. */
const arrow = new THREE.Group()
{
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.2, 0.4), transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide })
  const trace = new THREE.PlaneGeometry(0.75, 0.3).rotateX(-Math.PI / 2)
  const traces = Array.from({ length: 16 }, () => new THREE.Mesh(trace, mat))
  const shape = new THREE.Shape(); shape.moveTo(0, 0.85); shape.lineTo(1.5, 0); shape.lineTo(0, -0.85); shape.lineTo(0.4, 0)
  const tipEnd = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), mat)
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.3, 64).rotateX(-Math.PI / 2), mat)
  arrow.add(...traces, tipEnd, ring); arrow.visible = false
  for (const o of arrow.children) o.renderOrder = 20
  arrow.userData = { traces, tipEnd }
  scene.add(arrow)
}
let ghost = null
const fingers = new Map()
let aim = null, gesture = null

function vanishAim() {
  aim = null; arrow.visible = false
  if (ghost) { scene.remove(ghost); ghost = null }
  $("aim").classList.remove("visible")
}
function drawAim() {
  const dx = aim.to.x - aim.from.x, dz = aim.to.z - aim.from.z, d = Math.hypot(dx, dz)
  if (d < 1.2) { arrow.visible = false; $("aim").classList.remove("visible"); return }
  // The longer the drag, the faster.
  changeSpeed(clampTo(Math.round((30 + (d - 1.2) * 9) / 5) * 5, 30, 180))
  const ang = Math.atan2(dz, dx), force = (kmh - 30) / 150
  if (!ghost) { ghost = cars3d.ghost(kindChosen); scene.add(ghost) }
  ghost.position.copy(aim.from); ghost.rotation.y = -ang
  arrow.visible = true
  arrow.position.set(aim.from.x, 0.06, aim.from.z)
  arrow.rotation.y = -ang
  const comp = 5 + force * 13, { traces, tipEnd } = arrow.userData
  const busy = vehicles().some(c => { const e = info(c.i); return Math.hypot(e.x - aim.from.x, e.z - aim.from.z) < 3.4 })
  const run = (clock * (1.5 + force * 4)) % 1.2
  traces.forEach((t, i) => { t.position.x = 3.6 + i * 1.2 + run; t.visible = t.position.x < comp })
  tipEnd.position.x = comp
  v2.set(aim.from.x + Math.cos(ang) * (comp + 1), 0.6, aim.from.z + Math.sin(ang) * (comp + 1)).project(camera)
  const r = $("aim")
  r.classList.add("visible")
  r.style.left = `${clampTo((v2.x + 1) / 2 * innerWidth, 70, innerWidth - 70)}px`
  r.style.top = `${clampTo((1 - v2.y) / 2 * innerHeight, 90, innerHeight - 140)}px`
  r.innerHTML = `<b>${kmh}</b> km/h<small>${busy ? "no room here" : KINDS[kindChosen]}</small>`
}
const WITHOUT_START_NOW = "Hit start before launching a car."
function launchCar() {
  if (waiting) return notice(WITHOUT_START_NOW)
  const dx = aim.to.x - aim.from.x, dz = aim.to.z - aim.from.z
  if (Math.hypot(dx, dz) <= 1.2) return
  if (vehicles().some(c => { const e = info(c.i); return Math.hypot(e.x - aim.from.x, e.z - aim.from.z) < 3.4 })) return notice("Start the drag on a free stretch of asphalt.")
  const fresh = freshCar(kindChosen, aim.from.x, aim.from.z, Math.atan2(dz, dx), kmh / 3.6, cars.length)
  if (!fresh) return notice("The track is full. Restart the scene to launch more cars.")
  W.withoutBrake(fresh.i)
  idleFor = 0
  dir.chase(() => info(fresh.i))
}

// --- the camera is yours ---
let modeLaunch = false
const keys = new Set()
/** In the replay, taking over starts from the replay's lens, without a jump. */
const grab = () => { if (replay && dir.state.mode === "auto") dir.takeOver(targetR) }
const radiusCar = c => (c.visual.kind === 3 ? 3.4 : 2.2)
function carUnder(e) {
  onGround(e)
  let best = null, nearby = 1e9
  for (const c of vehicles()) {
    const i = info(c.i)
    v1.set(i.x, i.y, i.z)
    const t = v2.copy(v1).sub(radius.ray.origin).dot(radius.ray.direction)
    if (t > 0 && t < nearby && radius.ray.distanceToPoint(v1) < radiusCar(c)) { best = c; nearby = t }
  }
  return best
}
/** The point of the world under the pointer: a car or the ground. */
function under(e) {
  const c = carUnder(e)
  if (c) { const i = info(c.i); return new THREE.Vector3(i.x, i.y, i.z) }
  return onGround(e)
}
function followCar(c, hood) {
  if (!c) return
  grab()
  if (hood) dir.hood(c.i)
  else dir.follow(c.i)
}
/** The car closest to the center of the view. */
function focusedCar() {
  const a = dir.state.target
  return vehicles().map(c => ({ c, d: Math.hypot(info(c.i).x - a.x, info(c.i).z - a.z) })).sort((x, y) => x.d - y.d)[0]?.c
}
function modeCamera(name) {
  if (name === "auto") return dir.automatic()
  if (name === "free") { grab(); if (dir.state.mode !== "free") dir.takeOver(); return }
  followCar(cars[dir.state.car] && !cars[dir.state.car].box ? cars[dir.state.car] : focusedCar(), name === "hood")
}
function nextOneCar() {
  const vs = vehicles()
  if (!vs.length) return
  const i = vs.findIndex(c => c.i === dir.state.car)
  followCar(vs[(i + 1) % vs.length], dir.state.mode === "hood")
}
/** Back to the action without returning the camera to automatic. */
function centerOn() {
  if (dir.state.mode === "auto") return
  grab()
  const list = vehicles().map(c => info(c.i))
  const worth = p => list.reduce((s, e) => s + Math.max(0, 1 - Math.hypot(p.x - e.x, p.z - e.z) / 9) * (0.3 + Math.min(Math.hypot(e.vx, e.vz), 18) / 7 + (e.state === 1 || e.state === 3 ? 1.2 : 0) + Math.min(e.damage / 60000, 1)), 0)
  const p = list.map(e => ({ e, n: worth(e) })).sort((a, b) => b.n - a.n)[0]?.e
  if (p) dir.recenter(p, 15)
}
/** Arms (or disarms) a launch: the next drag on the asphalt launches a car and the camera comes back. */
function changeDrag(launch) {
  if (launch && waiting) { notice(WITHOUT_START_NOW); launch = false }
  modeLaunch = launch
  document.body.classList.toggle("launch", launch)
  $("launch").setAttribute("aria-pressed", launch)
  cursor()
}
function cursor(e) {
  screen.style.cursor = gesture === "pan" || e?.altKey ? "move" : modeLaunch || e?.shiftKey || gesture === "aim" ? "crosshair" : gesture === "spin" ? "grabbing" : "grab"
}
let helpView = false
function help(show = !$("help").classList.contains("visible")) {
  $("help").classList.toggle("visible", show)
  vanishTip()
}
function vanishTip() { helpView = true; $("tip").classList.remove("visible") }

screen.addEventListener("contextmenu", e => e.preventDefault())
screen.addEventListener("pointerdown", e => {
  screen.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, vx: 0, vy: 0, moved: false, button: e.button })
  vanishTip(); help(false); dir.halt()
  if (fingers.size === 2) { vanishAim(); gesture = "two"; return }
  if (e.button === 2 || e.button === 1 || e.altKey) gesture = "pan"
  else {
    const p = !replay && (modeLaunch || e.shiftKey) ? onGround(e) : null
    if (p) { aim = { from: p, to: p.clone() }; gesture = "aim" } else gesture = "spin"
  }
  cursor(e)
})
screen.addEventListener("pointermove", e => {
  const d = fingers.get(e.pointerId)
  if (!d) return cursor(e)
  const dx = e.clientX - d.x, dy = e.clientY - d.y, passed = Math.max(8, e.timeStamp - d.t) / 1000
  // A shaky click does not take anyone's camera.
  if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5 && fingers.size < 2) return
  d.moved = true
  if (gesture === "two" && fingers.size === 2) {
    const other = [...fingers].find(([id]) => id !== e.pointerId)[1]
    const before = Math.hypot(d.x - other.x, d.y - other.y), now = Math.hypot(e.clientX - other.x, e.clientY - other.y)
    grab()
    dir.pan(dx / 2, dy / 2)
    if (before > 10 && now > 10) dir.approach(before / now, under({ clientX: (e.clientX + other.x) / 2, clientY: (e.clientY + other.y) / 2 }))
  } else if (gesture === "spin") { grab(); dir.spin(dx, dy); d.vx = dx / passed; d.vy = dy / passed }
  else if (gesture === "pan") { grab(); dir.pan(dx, dy) }
  else if (gesture === "aim" && aim) { const p = onGround(e); if (p) aim.to.copy(p) }
  d.x = e.clientX; d.y = e.clientY; d.t = e.timeStamp
})
const letGo = e => {
  const d = fingers.get(e.pointerId)
  fingers.delete(e.pointerId)
  if (d && e.type === "pointerup") {
    if (gesture === "aim" && aim && d.moved) { launchCar(); changeDrag(false) }
    else if (gesture === "spin" && d.moved && e.timeStamp - d.t < 90 && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 40) dir.pack(d.vx, d.vy)
    // Click on a car: starts following it.
    else if (!d.moved && d.button === 0 && gesture !== "two") { const c = carUnder(e); if (c && !(dir.state.mode === "follow" && dir.state.car === c.i)) followCar(c) }
  }
  if (!fingers.size) { gesture = null; vanishAim(); cursor(e) }
}
screen.addEventListener("pointerup", letGo)
screen.addEventListener("pointercancel", letGo)
screen.addEventListener("dblclick", e => {
  const c = carUnder(e)
  if (c) return followCar(c)
  const p = onGround(e)
  if (p) { grab(); dir.recenter(p) }
})
// Two fingers on the trackpad, wheel or pinch (which arrives as a wheel with Ctrl).
screen.addEventListener("wheel", e => {
  e.preventDefault()
  vanishTip()
  const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
  if (!d) return
  grab()
  dir.approach(Math.exp(clampTo(d * (e.ctrlKey ? 0.012 : 0.0016), -0.4, 0.4)), d < 0 ? under(e) : null)
}, { passive: false })
// A pinch never zooms the page, not even over the buttons.
document.addEventListener("wheel", e => e.ctrlKey && e.preventDefault(), { passive: false })
for (const n of ["gesturestart", "gesturechange"]) document.addEventListener(n, e => e.preventDefault())

/** Held keys: move, rise, sink and turn, at the clock's pace and not the frame's. */
function keyboard(dt) {
  const v = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0)
  const mx = v("KeyD", "KeyA"), mz = v("KeyW", "KeyS"), my = v("KeyE", "KeyQ")
  const gx = v("ArrowRight", "ArrowLeft"), gy = v("ArrowUp", "ArrowDown")
  if (mx || mz || my || gx || gy) grab()
  if (gx || gy) dir.spin(gx * 1.7 * dt / 0.0062, gy * 1.0 * dt / 0.0048)
  dir.walk_(mx, mz, my, keys.has("ShiftLeft") || keys.has("ShiftRight"), dt)
}

function detonateOne() {
  if (waiting) return
  if (replay) finishReplay()
  const aliveOnes = vehicles().map(c => ({ c, e: info(c.i) })).filter(o => o.e.state !== 2)
  if (!aliveOnes.length) return
  aliveOnes.sort((a, b) => b.e.damage - a.e.damage)
  W.detonateCar(aliveOnes[0].c.i)
  idleFor = 0
  dir.state.stage = null
  for (const ev of W.events()) react(ev, true)
}
const mark = (group, attribute, value) => { for (const b of $(group).querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset[attribute] === String(value)) }
const toggleSlow = () => { slowManual = !slowManual; $("slow").setAttribute("aria-pressed", slowManual) }
const markPause = () => {
  const p = !!replay?.paused, b = $("pause")
  b.setAttribute("aria-pressed", p)
  b.querySelector("span").textContent = p ? "Resume" : "Pause"
  icon(b.querySelector(".ic"), p ? "resume" : "pauseIt")
}
const togglePause = () => {
  if (!replay) return
  replay.paused = !replay.paused
  markPause()
}
function toggleSound() {
  const on = sound.toggle()
  for (const id of ["sound", "soundQuick"]) $(id).setAttribute("aria-pressed", on)
  $("sound").querySelector("span").textContent = on ? "On" : "Off"
  icon($("soundQuick").querySelector(".ic"), on ? "sound" : "muted")
}
function closeSettings(isOpen = false) {
  document.body.classList.toggle("adjusting", isOpen)
  $("gear").setAttribute("aria-expanded", isOpen)
}
const choose = t => { kindChosen = t; mark("kinds", "kind", t) }
const changeSpeed = v => { kmh = v; $("vel").value = v; $("velOut").textContent = `${v} km/h` }
function changeExplosions(n) {
  explosions = n
  mark("explosions", "mode", n)
  W.adjust(explosions, SCENES[sceneCurrent].derby)
}
const fromButton = e => e.target.closest("button")?.dataset ?? {}
$("scenes").onclick = e => { const n = fromButton(e).scene; if (n) load(n) }
$("kinds").onclick = e => { const n = fromButton(e).kind; if (n !== undefined) choose(Number(n)) }
$("explosions").onclick = e => { const n = fromButton(e).mode; if (n !== undefined) changeExplosions(Number(n)) }
$("vel").oninput = e => changeSpeed(Number(e.target.value))
const repeat = () => load(sceneCurrent, { collapse: true })
$("reset").onclick = repeat
$("startNow").onclick = startNow
$("detonate").onclick = detonateOne
$("slow").onclick = toggleSlow
$("replay").onclick = beginReplay
$("exit").onclick = finishReplay
$("modes").onclick = e => { const n = fromButton(e).camera; if (n) modeCamera(n) }
$("launch").onclick = () => changeDrag(!modeLaunch)
$("recenter").onclick = centerOn
$("helpBtn").onclick = () => { closeSettings(); help() }
$("pause").onclick = togglePause
$("sound").onclick = $("soundQuick").onclick = toggleSound
$("gear").onclick = () => closeSettings(!document.body.classList.contains("adjusting"))
addEventListener("pointerdown", e => { if (!e.target.closest?.("#settings, #gear")) closeSettings() }, true)
// A button clicked with the pointer does not hold focus: space, Enter and arrows still belong to the track.
// Activated from the keyboard (detail 0), focus stays where the person put it.
document.addEventListener("click", e => { if (e.detail > 0) e.target.closest?.("button")?.blur() })

/** Idle for three seconds with the scene running, the interface fades. */
let stirred = 0
for (const n of ["pointermove", "pointerdown", "wheel", "touchstart"]) addEventListener(n, () => { stirred = clock; document.body.classList.remove("quiet") }, { capture: true, passive: true })
/** What each button can do now, and which is the main action of the moment (only one). */
function interfaceAlive() {
  const finished = !waiting && !!blow && clock - blow.when > 4
  const aliveOnes = vehicles().some(c => info(c.i).state !== 2)
  const lock = (id, yes) => { if ($(id).disabled !== yes) $(id).disabled = yes }
  lock("detonate", !aliveOnes)
  lock("replay", frames.length < 30)
  $("reset").classList.toggle("strong", !replay && finished)
  $("detonate").classList.toggle("strong", !replay && !finished && aliveOnes && !waiting)
  $("exit").classList.toggle("strong", !!replay)
  const quiet = !waiting && !replay && !modeLaunch && clock - stirred > 3 && !document.body.classList.contains("adjusting") && !$("help").classList.contains("visible") && !document.querySelector("button:focus-visible")
  document.body.classList.toggle("quiet", quiet)
}
const OF_CAMERA = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ShiftLeft", "ShiftRight"]
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey) return
  // Whoever reached a button by keyboard (Shift+Tab) uses Tab, Enter and space on it, not on the track.
  if (e.target.matches?.("button:focus-visible") && ["Tab", "Enter", " "].includes(e.key)) return
  if (e.key === "Tab" && e.shiftKey) return
  if (e.key === "Shift" || e.key === "Alt") cursor(e)
  if (OF_CAMERA.includes(e.code)) {
    // The arrows still move the speed slider when it is focused.
    if (e.target.tagName === "INPUT" && e.code.startsWith("Arrow")) return
    keys.add(e.code); vanishTip()
    if (e.code.startsWith("Arrow")) e.preventDefault()
    return
  }
  if (e.repeat) return
  const k = e.key.toLowerCase()
  if (k === " ") { e.preventDefault(); replay ? togglePause() : toggleSlow() }
  else if (k === "tab") { e.preventDefault(); nextOneCar() }
  else if (k === "x") detonateOne()
  else if (k === "r") repeat()
  else if (k === "enter") startNow()
  else if (k === "v") replay ? finishReplay() : beginReplay()
  else if (k === "c") dir.state.mode === "auto" ? modeCamera("free") : modeCamera("auto")
  else if (k === "l") changeDrag(!modeLaunch)
  else if (k === "f") centerOn()
  else if (k === "h" || k === "?") help()
  else if (k === "escape") {
    if ($("help").classList.contains("visible")) help(false)
    else if (document.body.classList.contains("adjusting")) closeSettings()
    else if (modeLaunch) changeDrag(false)
    else if (replay) finishReplay()
    document.activeElement?.blur()
  }
  else if ("1234".includes(k)) choose(Number(k) - 1)
})
addEventListener("keyup", e => { keys.delete(e.code); if (e.key === "Shift" || e.key === "Alt") cursor(e) })
addEventListener("blur", () => keys.clear())

// --- the loop ---
let before = 0, frameN = 0, modeSeen = ""
function frame(now) {
  requestAnimationFrame(frame)
  const dt = before ? Math.min(0.05, (now - before) / 1000) : 1 / 60
  if (before) measureBreath(now - before)
  before = now
  clock += dt
  frameN++
  let dtYes = 0
  if (replay) {
    dtYes = frameReplay(dt)
    scale = 0.2
  } else if (!waiting) {
    foresee()
    const want = slowManual ? 0.18 : clock < slowUntil ? slowForce : 1
    scale += (want - scale) * (1 - Math.exp(-dt * (want < scale ? 30 : 3.5)))
    remainder += dt * scale
    const steps = Math.min(80, Math.floor(remainder / H))
    remainder = Math.min(remainder - steps * H, H * 4)
    if (steps) {
      const t0 = performance.now()
      W.step(steps)
      cost.ms += ((performance.now() - t0) - cost.ms) * 0.05
      dtYes = steps * H
      const evs = W.events()
      for (const ev of evs) react(ev, true)
      record(evs)
    }
    if (SCENES[sceneCurrent].derby) derby(dtYes)
  }
  continuous(dtYes)
  if (dtYes > 0) lightLumes()
  effects.walk(dtYes)
  drawCars(dtYes)
  sound.tires(skid, scale)

  keyboard(dt)
  const s = dir.state
  let followed = null
  if (s.mode === "follow" || s.mode === "hood") {
    const c = cars[s.car]
    if (c && !c.box) followed = { ...info(c.i), truck: c.visual.kind === 3 }
    else dir.takeOver()
  }
  let target
  if (replay) {
    dof.pass.enabled = true
    if (s.mode === "auto") target = cameraReplay()
    else {
      target = dir.walk(dt, [], [], followed)
      dof.measure(camera.position.distanceTo(s.target), 0.3, effects.transparents)
    }
    s.tremor *= Math.exp(-dt * 8)
  } else {
    const focus = vehicles().map(c => {
      const e = info(c.i)
      const v = Math.hypot(e.vx, e.vz)
      const nearby = 1 / (1 + Math.hypot(e.x, e.z) * 0.08)
      return { x: e.x, y: e.y, z: e.z, weight: (0.15 + Math.min(v, 20) * 0.04 + (e.damage > 8000 ? 1 : 0) + (e.state ? 1.2 : 0)) * nearby * nearby }
    })
    target = SCENES[sceneCurrent].derby && s.mode === "auto" && !waiting ? dir.walk(dt, focusDerby(dt, vehicles().map(c => info(c.i))), focus) : dir.walk(dt, focus, focus, followed, waiting ? startView() : null)
  }
  if (s.mode !== modeSeen) {
    modeSeen = s.mode; mark("modes", "camera", s.mode)
    $("modeName").textContent = { auto: "Automatic", free: "Free", follow: "Follow car", hood: "Hood" }[s.mode]
  }
  interfaceAlive()
  if (aim) drawAim()
  stage.chase(target, camera.position)
  $("scoreboard").classList.toggle("visible", clock < scoreboardUntil)
  if (frameN % 20 === 0) {
    if (SCENES[sceneCurrent].derby) scoreboardDerby()
    if (clock > noticeUntil) $("info").textContent = `${vehicles().length} self-driving cars, empty · ${K()[2].toLocaleString("en-US")} beams · Blood: ${cost.ms.toFixed(1)} ms`
  }
  airHot()
  finishing.uniforms.time.value = clock
  finishing.uniforms.shock.value = dir.state.tremor
  finishing.uniforms.slow.value = Math.max(0, 1 - scale)
  finishing.uniforms.seed.value = (frameN % 97) * 1.7
  stage.reflect(camera)
  composer.render()
}
document.addEventListener("visibilitychange", () => { before = 0; sound.pause(document.hidden) })

// --- opening: everything that might stutter happens behind the entry screen ---
const nextOneFrame = () => new Promise(r => requestAnimationFrame(r))
async function open() {
  const times = (window.crash.times = []), landmark = n => times.push([n, Math.round(performance.now())])
  landmark("beginning")
  resizeAll()
  choose(0); changeExplosions(2)
  await nextOneFrame(); await nextOneFrame()
  renderer.debug.checkShaderErrors = false
  // One car of each kind, one crate and a whole explosion, to compile everything.
  W.zero()
  for (let t = 0; t < 4; t++) freshCar(t, t * 7 - 10, 0, middle, 0, 0)
  for (let i = 0; i < 4; i++) cars3d.ghost(i)
  const box = cars3d.box(); scene.add(box.obj)
  landmark("models")
  effects.explosion(0, 1, 0); effects.flame(0, 1, 0, 1, 1, 0.3, 1); effects.puddle("x", 3, 3, 1); effects.walk(0.1)
  camera.position.set(12, 6, 12); camera.lookAt(0, 0, 0)
  scene.add(arrow); arrow.visible = true
  const ghost0 = cars3d.ghost(0); scene.add(ghost0)
  drawCars(0)
  landmark("effects")
  await renderer.compileAsync(scene, camera)
  landmark("compiled")
  dof.pass.enabled = true
  for (let i = 0; i < 4; i++) {
    effects.walk(0.03)
    stage.reflect(camera); dof.measure(12, 1, effects.transparents); composer.render()
    await nextOneFrame()
  }
  landmark("warmed")
  dof.pass.enabled = false
  scene.remove(box.obj, ghost0); box.dispose(); arrow.visible = false
  number = 0
  load("crossroads")
  dir.walk(1 / 60, [{ x: 0, y: 1, z: 0, weight: 1 }])
  drawCars(0); stage.reflect(camera); composer.render()
  await nextOneFrame()
  composer.render()
  await nextOneFrame(); await nextOneFrame()
  landmark("ready")
  $("input").classList.add("outside")
  changeDrag(false)
  // The tip only shows on the first visit.
  let alreadySaw = false
  try { alreadySaw = !!localStorage.getItem("crash.tip"); localStorage.setItem("crash.tip", "1") } catch {}
  if (!alreadySaw) { $("tip").classList.add("visible"); setTimeout(vanishTip, 9000) }
  window.crash.ready = performance.now()
  requestAnimationFrame(frame)
}
// Hook for the capture scripts.
window.crash = {
  camera: dir.state, view: () => ({ mode: dir.state.mode, pos: camera.position.toArray(), base: dir.state.pos.toArray(), target: dir.state.target.toArray(), az: dir.state.az, el: dir.state.el, dist: dir.state.dist, car: dir.state.car, fov: camera.fov, launch: modeLaunch, scene: sceneCurrent, slow: slowManual, explosions, sound: sound.on, cars: vehicles().length, paused: !!replay?.paused, replay: !!replay, t: replay?.t, waiting, breath, heat: finishing.uniforms.heat.value.map(u => u.w) }),
  startNow,
  cargo: i => { const m = F(), b = L.M_CARGO + i * L.CARGO_F; return { latch: m[b + 1], tornOff: m[b + 2], inside: m[b + 3], doors: [m[b + 4], m[b + 5]] } },
  // For the cargo script: a truck stopped in the middle and another coming from behind at 90 km/h.
  hitRear: () => {
    load("wall"); startNow()
    cars.forEach(discard); cars = []; W.zero(); W.adjust(1, false); stage.clearBlocks()
    freshCar(3, 0, 0, 0, 0, 0)
    const i = freshCar(2, -13, 0, 0, 22, 1); if (i) W.withoutBrake(i.i)
  },
  onScreen: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, front: v.z < 1 } }, look: (x, z) => dir.look(x, z), load, detonateOne, beginReplay, changeExplosions, measureSound, ready: 0,
  state: () => ({ wick: F()[5], scale, blow, cars: vehicles().map(c => info(c.i)), boxes: cars.length - vehicles().length, cost: cost.ms, replay: replay && replay.n }),
}
open()
