// The "engine": runs in a Web Worker, so the physics (Blood) never holds up the drawing.
// This file goes into the HTML as TEXT and becomes the worker through a blob: URL (works on file://).
// It imports nothing; `self` is the only world it knows.
const CAP = 5_400_000, POINTS = 5000, DROPS = 900, MAXF = 32, MAX_OF = 16, MAXS = 40000, SPH = 640
let b, world, points, drops, cells, sources, objects, spheres, area = [3, 3], lobes = 0
let W = 0, H = 0, SIZE = 0, scene = 0, clock = 0, paused = false, advance = 0, nextOne = 0, frames = 0, average = 0
let lastTouch = -1e9, versionWallAt = -1, versionSources = 1, sentSources = 0, settings = null, base = null
let matterAlive = 2, palette = [[1, 0.2, 0.4], [0.1, 0.7, 1]]
const hands = new Map(), pool = [], waves = []
const F = (p, n) => new Float32Array(b.memory.buffer, p, n)
const H_PERSIST = 2, H_VISC = 3, H_GRAV = 4, H_VORT = 5, H_VERSION = 7, H_MIRROR = 8, H_FRAME = 9, H_ATTRACT_X = 10, H_ATTRACT_Y = 11, H_ATTRACT_F = 12, H_SCENE = 13, H_MATTER = 14
const cab = () => F(world, 96)

function colorOf(t, shift = 0) {
  const n = palette.length, x = (((t * 0.22 + shift) % n) + n) % n, i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f)
  return palette[i].map((v, k) => (v + (palette[(i + 1) % n][k] - v) * s) * 0.95)
}
const radiusDrops = () => Math.max(6, H * 0.043)

function start(wasm) {
  const mod = new WebAssembly.Module(wasm)
  b = new WebAssembly.Instance(mod, {}).exports
  b.__wasm_call_ctors?.()
  const alloc = n => { const p = b.blood_alloc(n, 16) >>> 0; if (!p) throw Error("out of memory"); return p }
  world = alloc(CAP * 4); points = alloc(POINTS * 20); drops = alloc(DROPS * 24); cells = alloc(MAXS * 4)
  sources = alloc(MAXF * 32); objects = alloc(MAX_OF * 32); spheres = alloc(SPH * 4)
  F(points, POINTS * 5).fill(0); F(sources, MAXF * 8).fill(0); F(objects, MAX_OF * 8).fill(0)
}

function assemble(m) {
  W = m.W; H = m.H; scene = m.scene; SIZE = b.fluid_size(W, H)
  if (SIZE > CAP) throw Error("grid too large")
  b.fluid_start(world, SIZE, W, H)
  F(objects, MAX_OF * 8).fill(0); F(spheres, SPH).fill(0)
  b.fluid_scene(world, SIZE, sources, MAXF * 8, scene === 6 ? 0 : scene)
  const c = cab()
  c[H_SCENE] = scene
  base = { persist: c[H_PERSIST], grav: c[H_GRAV], vort: c[H_VORT] }
  const p = F(points, POINTS * 5)
  for (let i = 0; i < POINTS; i++) {
    const x = 1.5 + Math.random() * (W - 4), y = 1.5 + Math.random() * (H - 4)
    p.set([x, y, x, y, Math.random()], i * 5)
  }
  if (scene === 6) {
    b.fluid_drops_start(world, SIZE, drops, DROPS * 6, radiusDrops())
    b.fluid_drops_splash(drops, DROPS * 6, W * 0.66, H * 0.4, radiusDrops() * 4, 4.5)
  }
  hands.clear(); waves.length = 0; versionWallAt = -1; versionSources++
  lastTouch = -1e9; frames = 0; matterAlive = 2
  applySettings()
  advance = [10, 30, 70, 110, 150, 60, 0][scene]
}

// The sliders add to what the scene asked for.
function applySettings() {
  if (!settings || !base) return
  const c = cab(), a = settings
  c[H_PERSIST] = Math.min(1, 1 - (1 - base.persist) * Math.pow(2, (60 - a.persist) / 14))
  c[H_GRAV] = base.grav + a.grav / 100 * 0.09
  c[H_VORT] = base.vort * a.vort / 45
  c[H_VISC] = a.visc / 100
  c[H_MIRROR] = a.mirror ? 1 : 0
}

function splash(x, y, force) { b.fluid_drops_splash(drops, DROPS * 6, x, y, radiusDrops() * 5, 8 * force) }
function explode(x, y, force, color) {
  if (scene === 6) splash(x, y, force * 0.9)
  else b.fluid_explode(world, SIZE, x, y, force, ...color)
  if (waves.length > 7) waves.shift()
  waves.push({ x, y, age: 0, force })
}

// Applies the hands once per step: holding still keeps acting.
function applyHands() {
  const c = cab()
  c[H_ATTRACT_F] = 0
  let i = 0
  for (const [id, m] of hands) {
    const x0 = m.ax ?? m.x, y0 = m.ay ?? m.y
    m.ax = m.x; m.ay = m.y
    const r = m.radius * H / 274, color = colorOf(clock, i * 1.7)
    // In the galaxy, ink and magnet are a heavy body that pulls gas and stars.
    if (scene === 5 && (m.f === 0 || m.f === 4)) { c[H_ATTRACT_X] = m.x; c[H_ATTRACT_Y] = m.y; c[H_ATTRACT_F] = 1 }
    else if (scene === 6 && m.f !== 8 && m.f !== 9) b.fluid_drops_play(drops, DROPS * 6, m.f, m.x, m.y, m.x - x0, m.y - y0, r * 1.3)
    else b.fluid_play(world, SIZE, m.f, x0, y0, m.x, m.y, r, ...color)
    if (m.end) hands.delete(id)
    i++
  }
}

// The beat: the kick pushes, the snare slashes from both sides, the hi-hat sprinkles.
function hit(kind, n) {
  lastTouch = clock
  const a = n * 2.39996, s = Math.sin(a), co = Math.cos(a)
  if (kind === "kick") explode(W / 2 + co * H * 0.2, H / 2 + s * H * 0.14, scene === 6 ? 0.45 : 0.7, colorOf(clock * 2, n % 5))
  else if (scene === 6) { if (kind === "box") splash(W / 2 + co * H * 0.25, H / 2 + s * H * 0.2, 0.5) }
  else if (kind === "box") {
    for (const side of [-1, 1]) {
      const x = W / 2 + side * H * 0.42, y = H / 2 + s * H * 0.28
      b.fluid_play(world, SIZE, 0, x, y, x - side * H * 0.1, y - side * H * 0.04, H * 0.032, ...colorOf(clock * 2, side + 2))
    }
  } else {
    const x = W / 2 + co * H * 0.36, y = H / 2 + s * H * 0.36
    b.fluid_play(world, SIZE, n % 2 ? 2 : 3, x, y, x, y, H * 0.022, ...colorOf(clock * 3, n % 4))
  }
}

function step() {
  clock += 1 / 60
  applyHands()
  const idle = clock - lastTouch > 2.5 && !hands.size
  const c = cab()
  if (scene === 6) {
    if (clock - lastTouch > 1.5 && !hands.size) {
      // At rest the mass breathes in waves; every now and then a lobe stretches out and comes back.
      b.fluid_drops_ripple(drops, DROPS * 6, radiusDrops(), clock, 0.05)
      const q = Math.round(clock * 60)
      if (q % 260 === 200) {
        const a = ++lobes * 2.39996
        splash(W / 2 + Math.cos(a) * H * 0.1, H / 2 + Math.sin(a) * H * 0.07, 0.13)
      }
    }
    b.fluid_drops_step(world, SIZE, drops, DROPS * 6, cells, MAXS, radiusDrops(), Math.max(0, (settings?.grav ?? 0) / 60))
    b.fluid_drops_spheres(world, SIZE, drops, DROPS * 6, cells, MAXS, spheres, SPH, radiusDrops())
    c[H_FRAME]++
  } else {
    b.fluid_sources(world, SIZE, sources, MAXF * 8, clock)
    b.fluid_animate(world, SIZE, scene, idle ? 1 : 0, clock, ...colorOf(clock * 1.5), ...colorOf(clock * 1.5, 2.2))
    b.fluid_objects(world, SIZE, objects, MAX_OF * 8, area[0], area[1])
    b.fluid_step(world, SIZE)
    if (scene !== 4) b.fluid_carry(world, SIZE, points, POINTS * 5)
  }
  for (const o of waves) o.age++
  while (waves.length && waves[0].age > 24) waves.shift()
}

// Copies a chunk of Blood's memory into a reused buffer, ready to be transferred.
function copy(ptr, floats) {
  let buf
  const i = pool.findIndex(x => x.byteLength === floats * 4)
  buf = i >= 0 ? pool.splice(i, 1)[0] : new ArrayBuffer(floats * 4)
  const leave = new Float32Array(buf)
  leave.set(F(ptr, floats))
  return leave
}

function send() {
  const c = cab(), m = { t: "frame", W, H, scene, clock, ms: average, advancing: advance > 0 }
  m.objects = copy(objects, MAX_OF * 8)
  m.waves = waves.map(o => [o.x, o.y, o.age, o.force])
  if (scene === 6) {
    m.spheres = copy(spheres, SPH)
  } else {
    m.ink = copy(world + b.fluid_where_ink(W, H) * 4, W * H * 4)
    // The materials only travel while they exist (plus two frames, to clear the texture).
    matterAlive = c[H_MATTER] ? 2 : matterAlive - 1
    if (matterAlive >= 0) m.matter = copy(world + b.fluid_where_matter(W, H) * 4, W * H * 4)
    if (scene !== 4) m.points = copy(points, POINTS * 5)
  }
  if (c[H_VERSION] !== versionWallAt) { versionWallAt = c[H_VERSION]; m.wallAt = copy(world + b.fluid_where_wall_at(W, H) * 4, W * H) }
  if (sentSources !== versionSources) { sentSources = versionSources; m.sources = copy(sources, MAXF * 8) }
  const carry = [m.objects, m.spheres, m.ink, m.matter, m.points, m.wallAt, m.sources].filter(Boolean).map(a => a.buffer)
  self.postMessage(m, carry)
}

function walk() {
  if (!b || !W) return setTimeout(walk, 16)
  const now = performance.now()
  if (paused) { nextOne = now; return setTimeout(walk, 50) }
  const t0 = performance.now()
  step()
  average = average * 0.95 + (performance.now() - t0) * 0.05
  // When fast-forwarding a scene, few frames go to the screen: sending all of them would stall the drawing.
  if (!(advance > 0 && !hands.size && advance % 12)) send()
  if (advance > 0 && !hands.size) { advance--; nextOne = performance.now(); return setTimeout(walk, 4) }
  advance = 0
  nextOne = Math.max(nextOne + 1000 / 60, performance.now() - 34)
  setTimeout(walk, Math.max(0, nextOne - performance.now()))
}

function free(ptr, n) { const f = F(ptr, n * 8); for (let i = 0; i < n; i++) if (!f[i * 8]) return i; return -1 }

self.onmessage = ({ data: m }) => {
  if (m.t === "giveBack") { for (const x of m.bufs) if (pool.length < 24) pool.push(x); return }
  if (m.t === "beginning") { start(m.wasm); nextOne = performance.now(); walk(); return }
  if (m.t === "assemble") assemble(m)
  else if (m.t === "area") area = [m.top * (H - 2), m.base * (H - 2)]
  else if (m.t === "settings") { settings = m.a; if (W) applySettings() }
  else if (m.t === "palette") palette = m.colors
  else if (m.t === "pause") paused = m.v
  else if (m.t === "hands") {
    const alive = new Set()
    for (const x of m.hands) {
      alive.add(x.id)
      const hasAny = hands.get(x.id)
      if (hasAny) Object.assign(hasAny, x, { end: false })
      else hands.set(x.id, { ...x })
    }
    // Whoever left still applies the last stretch on the next step.
    for (const [id, x] of hands) if (!alive.has(id)) x.end = true
    if (m.real) lastTouch = clock
  } else if (m.t === "explode") { explode(m.x, m.y, m.force, colorOf(clock, Math.random() * 4)); lastTouch = clock }
  else if (m.t === "splash") { splash(m.x, m.y, m.force); lastTouch = clock }
  else if (m.t === "hit") hit(m.kind, m.n)
  else if (m.t === "plant") {
    const i = free(sources, MAXF)
    if (i >= 0) { F(sources, MAXF * 8).set([m.kind, m.x, m.y, m.ang, ...colorOf(clock, i * 1.3), 1], i * 8); versionSources++ }
    lastTouch = clock
  } else if (m.t === "source") {
    const f = F(sources, MAXF * 8)
    if (m.remove) f[m.i * 8] = 0
    else { if (m.x !== undefined) { f[m.i * 8 + 1] = m.x; f[m.i * 8 + 2] = m.y } if (m.ang !== undefined) f[m.i * 8 + 3] = m.ang }
    versionSources++; lastTouch = clock
  } else if (m.t === "loose") {
    const i = free(objects, MAX_OF)
    if (i >= 0) F(objects, MAX_OF * 8).set([m.kind, m.x, m.y, m.vx ?? (Math.random() - 0.5) * 2, m.vy ?? (Math.random() - 0.5) * 2, 0, 0, 0], i * 8)
  } else if (m.t === "object") {
    const o = F(objects, MAX_OF * 8), k = m.i * 8
    if (m.remove) o[k] = 0
    else if (m.end) o[k + 7] = 0
    else {
      // Dragging: the position follows the finger and the velocity keeps the momentum for the throw.
      o[k + 3] = o[k + 3] * 0.4 + (m.x - o[k + 1]) * 0.6
      o[k + 4] = o[k + 4] * 0.4 + (m.y - o[k + 2]) * 0.6
      o[k + 1] = m.x; o[k + 2] = m.y; o[k + 7] = 1
    }
    lastTouch = clock
  }
}
