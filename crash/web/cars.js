// The bodywork you see: surfaces generated from the mold the physics uses, with each
// vertex tied to 8 nodes. The deformation itself is done in the wasm (skin.blood).
import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { mold, reserveSkin, reserveOutput, skin } from "./world.js"

export const KINDS = ["Sedan", "Sports", "SUV", "Truck"]
export const COLORS = [
  [0x8e0f1f, 0x1c3f7a, 0xd8d8d4, 0x0d5b52, 0x17181c, 0x9b5a10],
  [0xd01028, 0xe8a200, 0x1259c9, 0x35a81c, 0xe34d00],
  [0x24272e, 0x93989f, 0x3b0d12, 0x0f2b46, 0x586448],
  [0xb5231f, 0x1f4f8a, 0xd8a400],
]
const lerp = (a, b, t) => a + (b - a) * t
const clampTo = (x, a, b) => Math.min(b, Math.max(a, x))

// --- soft noise for the creases of dented metal ---
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1 }
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const f = t => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi)
  const h = (a, b, c) => hash(xi + a, yi + b, zi + c)
  return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w)
}

// --- tying: the 8 corners of the cell and their weights (trilinear interpolation) ---
function trilinear(nodes, tx, tz, ty) {
  const vi = [], vw = []
  for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) for (let l = 0; l < 2; l++) {
    vi.push(nodes(a, c, l))
    vw.push((a ? tx : 1 - tx) * (c ? tz : 1 - tz) * (l ? ty : 1 - ty))
  }
  return [vi, vw]
}

function makeTies(m) {
  const n = m.n
  const segment = (xs, x, a, b) => { let i = a; while (i < b - 1 && x > xs[i + 1]) i++; return i }
  const hull = (x, y, z) => {
    const i = segment(m.x, x, 0, n - 1)
    const tx = clampTo((x - m.x[i]) / (m.x[i + 1] - m.x[i]), -0.5, 1.5)
    const w = lerp(m.width[i], m.width[i + 1], tx), y0 = lerp(m.floorTop[i], m.floorTop[i + 1], tx), y1 = lerp(m.waist[i], m.waist[i + 1], tx)
    const col = z < 0 ? 0 : 1, tz = z < 0 ? (z + w) / w : z / w
    return trilinear((a, c, l) => (i + a) * 6 + (col + c) * 2 + l, tx, tz, clampTo((y - y0) / (y1 - y0), -0.35, 1.2))
  }
  const roof = (x, y, z, e) => {
    let t = 0.5, u = 0.5
    for (let it = 0; it < 6; it++) {
      const yb = lerp(m.waist[e], m.waist[e + 1], t), yt = lerp(m.ty[e], m.ty[e + 1], t)
      u = clampTo((y - yb) / (yt - yb), -0.1, 1.2)
      const xa = lerp(m.x[e], m.tx[e], u), xb = lerp(m.x[e + 1], m.tx[e + 1], u)
      t = clampTo((x - xa) / (xb - xa || 1), -0.5, 1.5)
    }
    const w = lerp(lerp(m.width[e], m.width[e + 1], t), lerp(m.tw[e], m.tw[e + 1], t), u)
    const col = z < 0 ? 0 : 1, tz = z < 0 ? (z + w) / w : z / w
    return trilinear((a, c, l) => l ? n * 6 + (e + a - m.r0) * 3 + col + c : (e + a) * 6 + (col + c) * 2 + 1, t, tz, u)
  }
  // Pieces: their nodes start after the bodywork and the 4 wheels.
  const beginning = []
  let nextOne = n * 6 + (m.r1 - m.r0 + 1) * 3 + 4
  m.pieces.forEach((p, i) => { beginning[i] = nextOne; if (p.exists) nextOne += p.nx * p.nz * 2 })
  const piece = i => (x, y, z) => {
    const p = m.pieces[i]
    const fx = clampTo((x - p.x0) / (p.x1 - p.x0), -0.6, 1.6) * (p.nx - 1), fz = clampTo((z - p.z0) / (p.z1 - p.z0), -0.6, 1.6) * (p.nz - 1)
    const ix = clampTo(Math.floor(fx), 0, p.nx - 2), iz = clampTo(Math.floor(fz), 0, p.nz - 2)
    const t = fx / (p.nx - 1), yb = lerp(p.low0, p.low1, t), ya = lerp(p.high0, p.high1, t)
    return trilinear((a, c, l) => beginning[i] + (ix + a) * p.nz * 2 + (iz + c) * 2 + l, fx - ix, fz - iz, clampTo((y - yb) / (ya - yb), -1, 2))
  }
  return { hull, roof, piece }
}

const MATERIALS = ["paintwork", "glass", "black", "dark", "headlight", "taillight", "chrome", "load", "sensor", "engine", "bench"]
// How much each material crumples: sheet folds; glass and mechanics almost nothing.
const DENT = { paintwork: 1, glass: 0.2, black: 0.8, dark: 0.25, headlight: 0.7, taillight: 0.7, chrome: 0.8, load: 0.9, sensor: 0.3, engine: 0.12, bench: 0.2 }

class Builder {
  constructor() { this.pos = []; this.vi = []; this.vw = []; this.amp = []; this.tri = Object.fromEntries(MATERIALS.map(k => [k, []])); this.panes = []; this.core = 0.8 }
  v(p, tie) {
    const [i, w] = tie(p[0], p[1], p[2])
    this.pos.push(p[0], p[1], p[2]); this.vi.push(...i); this.vw.push(...w); this.amp.push(0)
    return this.pos.length / 3 - 1
  }
  /** How much triangle (a, b, c) points away from the car's core. */
  outward(a, b, c) {
    const p = this.pos, u = k => p[b * 3 + k] - p[a * 3 + k], v = k => p[c * 3 + k] - p[a * 3 + k]
    const middle = k => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3
    const x = middle(0)
    return (u(1) * v(2) - u(2) * v(1)) * (x - clampTo(x, -1.5, 1.5)) + (u(2) * v(0) - u(0) * v(2)) * (middle(1) - this.core) + (u(0) * v(1) - u(1) * v(0)) * middle(2)
  }
  tris(mat, span) {
    if (span === undefined) return this.tri[mat]
    return (this.panes[span] ??= [])
  }
  /** Surface f(s, t) sampled at `ss` × `ts`; `mat(s, t)` picks the material of each quad. */
  grid(ss, ts, f, mat, tie) {
    const id = []
    for (const s of ss) id.push(ts.map(t => this.v(f(s, t), tie)))
    // Every triangle facing outward, otherwise soft light cancels out at the seams.
    let outside = 0
    for (let i = 0; i + 1 < ss.length; i++) for (let j = 0; j + 1 < ts.length; j++) outside += this.outward(id[i][j], id[i + 1][j], id[i + 1][j + 1])
    const turnInto = outside < 0
    for (let i = 0; i + 1 < ss.length; i++) for (let j = 0; j + 1 < ts.length; j++) {
      const m = mat((ss[i] + ss[i + 1]) / 2, (ts[j] + ts[j + 1]) / 2)
      if (!m) continue
      const [name, span] = Array.isArray(m) ? m : [m]
      const a = id[i][j], b = id[i + 1][j], c = id[i + 1][j + 1], d = id[i][j + 1]
      this.tris(name, span).push(...(turnInto ? [a, c, b, a, d, c] : [a, b, c, a, c, d]))
      for (const v of [a, b, c, d]) this.amp[v] = Math.max(this.amp[v], DENT[name])
    }
  }
  /** A ready-made three.js geometry (box, cylinder...), tied vertex by vertex. */
  solid(geo, mat, tie) {
    const p = geo.attributes.position, base = this.pos.length / 3
    for (let i = 0; i < p.count; i++) this.v([p.getX(i), p.getY(i), p.getZ(i)], tie)
    const ix = geo.index ? geo.index.array : [...Array(p.count).keys()]
    for (const i of ix) this.tri[mat].push(base + i)
    for (let i = 0; i < p.count; i++) this.amp[base + i] = DENT[mat]
  }
}

/** Weld indices: who moves together (`join`) and who shares the same light (`weld`). */
function weld(C) {
  const n = C.pos.length / 3, nor = new Float32Array(n * 3)
  const all = [...C.panes.filter(Boolean), ...Object.values(C.tri)]
  for (const t of all) for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]], p = C.pos
    const u = k => p[b * 3 + k] - p[a * 3 + k], v = k => p[c * 3 + k] - p[a * 3 + k]
    const x = u(1) * v(2) - u(2) * v(1), y = u(2) * v(0) - u(0) * v(2), z = u(0) * v(1) - u(1) * v(0)
    for (const q of [a, b, c]) { nor[q * 3] += x; nor[q * 3 + 1] += y; nor[q * 3 + 2] += z }
  }
  for (let i = 0; i < n; i++) { const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1; nor[i * 3] /= l; nor[i * 3 + 1] /= l; nor[i * 3 + 2] /= l }
  const join = new Uint32Array(n), softs = new Uint32Array(n), places = new Map()
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(C.pos[i * 3] * 250)},${Math.round(C.pos[i * 3 + 1] * 250)},${Math.round(C.pos[i * 3 + 2] * 250)}|${C.vi[i * 8]},${C.vi[i * 8 + 7]}`
    let group = places.get(key)
    if (!group) places.set(key, (group = [i]))
    join[i] = group[0]
    const equal = group.find(j => nor[i * 3] * nor[j * 3] + nor[i * 3 + 1] * nor[j * 3 + 1] + nor[i * 3 + 2] * nor[j * 3 + 2] > 0.64)
    if (equal === undefined) group.push(i)
    softs[i] = equal ?? i
  }
  return { join, weld: softs }
}

const band = (a, b, step) => { const n = Math.max(1, Math.ceil((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n) }
const unique = v => [...v].sort((a, b) => a - b).filter((x, i, s) => i === 0 || x - s[i - 1] > 0.0008)

function soft(xs, ys, x) {
  const n = xs.length
  let i = 0
  while (i < n - 2 && x > xs[i + 1]) i++
  const t = clampTo((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1)
  const d = k => k <= 0 ? (ys[1] - ys[0]) / (xs[1] - xs[0]) : k >= n - 1 ? (ys[n - 1] - ys[n - 2]) / (xs[n - 1] - xs[n - 2]) : (ys[k + 1] - ys[k - 1]) / (xs[k + 1] - xs[k - 1])
  const h = xs[i + 1] - xs[i], t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * d(i) + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * d(i + 1)
}

function build(kind) {
  const m = mold(kind), A = makeTies(m), C = new Builder()
  const truck = kind === 3
  const xr = m.x[0] - 0.05, xf = m.x[m.n - 1] + 0.05
  const [hood, lid, doorE, , pcF, pcT] = m.pieces
  const cabA = truck ? 6 : m.r0, cabB = m.r1
  const RArc = m.radius * 1.17
  C.core = truck ? 1.9 : (m.waist[3] + m.floorTop[3]) / 2

  // A smooth profile along the length, rounded at the ends.
  const profile = x => {
    const d = Math.min(x - xr, xf - x), k = clampTo(d / (truck ? 0.18 : 0.42), 0, 1), r = Math.sqrt(1 - (1 - k) ** 2)
    return {
      w: soft(m.x, m.width, x) * (truck ? 0.93 + 0.07 * r : 0.84 + 0.16 * r),
      y0: soft(m.x, m.floorTop, x) + (1 - r) * 0.09,
      y1: soft(m.x, m.waist, x) - (1 - r) * 0.07,
    }
  }
  const arch = x => {
    let a = 0
    for (const xa of [m.axisF, m.axisT]) { const dx = x - xa; if (Math.abs(dx) < RArc) a = Math.max(a, m.radius + Math.sqrt(RArc * RArc - dx * dx)) }
    return a
  }
  // Half cross-section: from the middle of the floor to the middle of the hood.
  const section = x => {
    const { w, y0, y1 } = profile(x), h = y1 - y0
    const p = [[0, y0], [w - 0.36, y0], [0.9 * w, y0 + 0.012], [0.972 * w, y0 + 0.075], [0.988 * w, y0 + 0.18], [w, y0 + 0.43 * h],
      [1.016 * w, y0 + 0.66 * h], [0.988 * w, y1 - 0.1], [0.955 * w, y1 - 0.025], [0.875 * w, y1 + 0.012], [0.62 * w, y1 + 0.04], [0.3 * w, y1 + 0.058], [0, y1 + 0.064]]
    const a = Math.min(arch(x), y1 - 0.07)
    if (a > y0 + 0.02) {
      p[2] = [w - 0.36, a]
      for (let i = 3; i <= 7; i++) p[i] = [p[i][0] + (i < 6 ? 0.012 : 0), Math.max(p[i][1], a + (i - 3) * 0.008)]
    }
    return p
  }

  const rims = [xr, xf]
  for (const xa of [m.axisF, m.axisT]) for (const d of [-RArc, -RArc * 0.93, -RArc * 0.75, -RArc * 0.4, 0, RArc * 0.4, RArc * 0.75, RArc * 0.93, RArc]) rims.push(xa + d, xa + d - 0.002, xa + d + 0.002)
  for (const p of m.pieces) if (p.exists) rims.push(p.x0, p.x1)
  rims.push(xr + 0.04, xr + 0.11, xr + 0.21, xf - 0.04, xf - 0.11, xf - 0.21)
  let xs = unique([...rims, ...band(xr, xf, truck ? 0.09 : 0.055)].filter(x => x >= xr && x <= xf))

  // Which piece owns each bodywork quad (section s, position x).
  const owner = (x, s, side) => {
    if (s >= 9) {
      if (hood.exists && x > hood.x0 && x < hood.x1) return 0
      if (!truck && kind !== 2 && x > lid.x0 && x < lid.x1) return 1
    }
    if (s >= 3 && s <= 8 && doorE.exists && x > doorE.x0 && x < doorE.x1) return side < 0 ? 2 : 3
    if (s <= 6 && x > xf - 0.21) return 4
    if (s <= 6 && x < xr + 0.21) return 5
    return -1
  }
  const underCab = x => x > m.x[cabA] + 0.04 && x < m.x[cabB] - 0.04 || truck && x < m.x[5]
  const matBodywork = (x, s) => {
    if (s <= 2) return "black"
    if (s === 3) return "black"
    if (s >= 9 && underCab(x)) return "dark"
    return "paintwork"
  }
  for (const side of [-1, 1]) {
    for (let s = 0; s < 12; s++) {
      // Contiguous stretches with the same owner become a patch with its own edges (the gap).
      let ini = 0
      while (ini < xs.length - 1) {
        const d = owner((xs[ini] + xs[ini + 1]) / 2, s, side)
        let end = ini + 1
        while (end < xs.length - 1 && owner((xs[end] + xs[end + 1]) / 2, s, side) === d) end++
        const stretch = xs.slice(ini, end + 1)
        const a = d < 0 ? A.hull : A.piece(d)
        const slack = x => d < 0 ? x : x === stretch[0] && x > xr + 0.01 ? x + 0.01 : x === stretch.at(-1) && x < xf - 0.01 ? x - 0.01 : x
        C.grid(stretch, [0, 0.5, 1], (x, t) => {
          const xx = slack(x), p = section(xx)
          let [za, ya] = p[s], [zb, yb] = p[s + 1]
          return [xx, lerp(ya, yb, t), side * lerp(za, zb, t)]
        }, x => matBodywork(x, s), a)
        // Lining behind the pieces: it is what shows when they come off. On the door, only the
        // sill and the pillars, so the seats inside can be seen.
        if (d >= 0 && d < 4) {
          const lining = (xs2, depth, mat) => C.grid(xs2, [0, 0.5, 1], (x, t) => {
            const p = section(x), j = s + t, i = Math.min(Math.floor(j), 11), f = j - i
            const z = lerp(p[i][0], p[i + 1][0], f), y = lerp(p[i][1], p[i + 1][1], f)
            return [x, d < 2 ? y - 0.13 : y, side * (d < 2 ? z * 0.96 : z - depth)]
          }, () => mat, A.hull)
          if (d < 2) lining(stretch, 0, "dark")
          else {
            if (s <= 3) lining(stretch, 0.07, "chrome")
            lining([stretch[0], stretch[0] + 0.07], 0.05, "black")
            lining([stretch.at(-1) - 0.07, stretch.at(-1)], 0.05, "black")
          }
        }
        ini = end
      }
    }
  }

  // End caps (nose and rear).
  const bulge = truck ? 0.025 : 0.075
  const centerTip = x => { const q = profile(x); return (q.y0 + q.y1) / 2 }
  for (const [x, dir] of [[xf, 1], [xr, -1]]) {
    const halfWidth = section(x), ring = [...halfWidth.map(([z, y]) => [z, y]), ...halfWidth.slice(0, -1).reverse().map(([z, y]) => [-z, y])]
    const yc = centerTip(x), rings = [0, 0.14, 0.3, 0.52, 0.76, 1]
    const bump = dir > 0 ? pcF : pcT, iBump = dir > 0 ? 4 : 5
    const cutAt = bump.high0 + 0.04
    for (let s = 0; s + 1 < ring.length; s++) {
      const point = (k, t) => {
        const z = lerp(ring[s][0], ring[s + 1][0], t), y = lerp(ring[s][1], ring[s + 1][1], t)
        return [x + dir * bulge * (1 - (1 - k) ** 2), lerp(y, yc, k), z * (1 - k)]
      }
      for (let r = 0; r + 1 < rings.length; r++) {
        const middleY = lerp(lerp(ring[s][1], ring[s + 1][1], 0.5), yc, (rings[r] + rings[r + 1]) / 2)
        const door = kind === 2 && dir < 0 && middleY >= cutAt
        const a = middleY < cutAt ? A.piece(iBump) : door ? A.piece(1) : A.hull
        C.grid([rings[r], (rings[r] + rings[r + 1]) / 2, rings[r + 1]], [0, 0.5, 1], point, () => middleY < profile(x).y0 + 0.15 ? "black" : "paintwork", a)
      }
    }
  }

  // Front: headlights, light band, grille. Rear: taillights and plate.
  const decal = (dir, z0, z1, y0, y1, mat, tie, rise = 0, output = 0.012) => {
    const x = dir > 0 ? xf : xr, q = profile(x), yc = centerTip(x), h = (q.y1 - q.y0) / 2
    C.grid(band(z0, z1, 0.06), band(y0, y1, 0.04), (z, y) => {
      const k = clampTo(1 - Math.max(Math.abs(z) / q.w, Math.abs(y - yc) / h), 0, 1)
      return [x + dir * (bulge * (1 - (1 - k) ** 2) + output), y + rise * Math.abs(z) / q.w, z]
    }, () => mat, tie)
  }
  const qf = profile(xf), qr = profile(xr)
  for (const s of [-1, 1]) {
    decal(1, s * qf.w * 0.5, s * qf.w * 0.9, qf.y1 - 0.2, qf.y1 - 0.09, "headlight", A.hull, 0.02)
    decal(1, s * qf.w * 0.47, s * qf.w * 0.93, qf.y1 - 0.22, qf.y1 - 0.075, "black", A.hull, 0.02, 0.006)
    decal(-1, s * qr.w * 0.44, s * qr.w * 0.92, qr.y1 - 0.17, qr.y1 - 0.08, "taillight", A.hull, 0.02)
    decal(1, s * qf.w * 0.55, s * qf.w * 0.82, qf.y0 + 0.07, qf.y0 + 0.14, "black", A.piece(4))
  }
  decal(1, -qf.w * 0.46, qf.w * 0.46, qf.y1 - 0.11, qf.y1 - 0.092, "headlight", A.hull)
  decal(-1, -qr.w * 0.44, qr.w * 0.44, qr.y1 - 0.125, qr.y1 - 0.105, "taillight", A.hull)
  const gy1 = truck ? qf.y1 - 0.1 : qf.y1 - 0.24, gy0 = truck ? qf.y0 + 0.2 : qf.y0 + 0.1
  decal(1, -qf.w * 0.44, qf.w * 0.44, gy0, gy1, "black", A.hull, 0, 0.008)
  for (let i = 1; i <= 3; i++) { const y = lerp(gy0, gy1, i / 4); decal(1, -qf.w * 0.4, qf.w * 0.4, y, y + 0.016, "chrome", A.hull, 0, 0.018) }
  decal(-1, -0.24, 0.24, qr.y1 - 0.34, qr.y1 - 0.21, "chrome", kind === 2 ? A.piece(1) : A.hull)

  // Wheel arches (black trim) and the dark inside them.
  for (const xa of [m.axisF, m.axisT]) for (const side of [-1, 1]) {
    const angs = band(0.02, Math.PI - 0.02, 0.2)
    C.grid(angs, [0, 0.5, 1], (a, t) => {
      const x = xa - Math.cos(a) * (RArc + t * 0.075), q = profile(x)
      const y = Math.max(q.y0 - 0.02, Math.min(q.y1 - 0.05, m.radius + Math.sin(a) * (RArc + t * 0.075)))
      return [x, y, side * (q.w * 1.012 + 0.012 * Math.sin(t * Math.PI))]
    }, () => "black", A.hull)
  }

  // --- cab ---
  const yc = (e, t) => lerp(m.waist[e], m.ty[e], t)
  const xc = (e, t) => lerp(m.x[e], m.tx[e], t)
  const wc = (e, t) => lerp(m.width[e] * 0.945, m.tw[e], t)
  const cells = cabB - m.r0
  for (let e = cabA; e < cabB; e++) {
    const comp = Math.abs(m.x[e + 1] - m.x[e])
    const rear = e === cabA ? (kind === 0 ? 0.34 : kind === 1 ? 0.28 : 0.13) : 0.055 / comp
    const front = e === cabB - 1 ? 0.12 : 0.055 / comp
    for (const side of [-1, 1]) {
      const span = (e - m.r0) * 2 + (side < 0 ? 0 : 1)
      const ss = unique([0, rear * 0.5, rear, ...band(rear, 1 - front, 0.09 / comp), 1 - front, 1 - front * 0.5, 1])
      C.grid(ss, [0, 0.075, 0.16, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.86, 0.93, 1], (s, t) => {
        const z = lerp(wc(e, t), wc(e + 1, t), s) + Math.sin(Math.PI * Math.min(t, 1)) * 0.028
        return [lerp(xc(e, t), xc(e + 1, t), s), lerp(yc(e, t), yc(e + 1, t), s), side * z]
      }, (s, t) => {
        if (t < 0.075) return "black"
        const pillar = s < rear || s > 1 - front
        if (t < 0.86 && !pillar) return ["glass", span]
        const outside = (e === cabA && s < rear) || (e === cabB - 1 && s > 1 - front)
        return pillar && !outside && t < 0.86 ? "black" : "paintwork"
      }, (x, y, z) => A.roof(x, y, z, e))
    }
    // Roof, with its ends curved to meet the glass.
    C.grid(band(0, 1, 0.12), band(-1, 1, 0.12), (s, v) => {
      const b = 1 - v * v
      const bx = (e === cabB - 1 ? 0.077 * b * s * s : 0) - (e === cabA ? 0.06 * b * (1 - s) ** 2 : 0)
      return [lerp(m.tx[e], m.tx[e + 1], s) + bx, lerp(m.ty[e], m.ty[e + 1], s) + 0.05 * b, v * lerp(m.tw[e], m.tw[e + 1], s)]
    }, () => "paintwork", (x, y, z) => A.roof(x, y, z, e))
  }
  // Windshield and rear window.
  for (const [e, dir, base, idx] of [[cabB, 1, cabB - 1, cells * 2], [cabA, -1, cabA, cells * 2 + 1]]) {
    const bx = dir > 0 ? 0.11 : -0.085
    C.grid([-1, -0.9, -0.75, -0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1], [0, 0.07, 0.16, 0.25, 0.35, 0.45, 0.55, 0.65, 0.78, 0.9, 1], (v, t) => {
      const b = 1 - v * v
      return [xc(e, t) + bx * b * (1 - 0.3 * t), yc(e, t) + 0.05 * b * t + (1 - t) * b * 0.025, v * wc(e, t)]
    }, (v, t) => t < 0.07 ? "black" : Math.abs(v) < 0.9 && t < 0.9 ? ["glass", idx] : "paintwork", (x, y, z) => A.roof(x, y, z, base))
  }

  // Truck box: riveted panels, pillars, doors with latches, fenders.
  if (truck) {
    const cargo = (ss, ts, f, mat, e) => C.grid(ss, ts, f, () => mat, (x, y, z) => A.roof(x, y, z, e))
    const chassis = (ss, ts, f, mat) => C.grid(ss, ts, f, () => mat, A.hull)
    const w = 1.235
    for (let e = 0; e < 5; e++) {
      const xx = s => lerp(m.x[e], m.x[e + 1], s), comp = m.x[e + 1] - m.x[e]
      for (const side of [-1, 1]) {
        // Sheet panel, slightly puffed in the middle.
        cargo(band(0, 1, 0.09 / comp), band(0, 1, 0.06), (s, t) => [xx(s), lerp(1.56, 3.08, t), side * (w + Math.max(0, Math.sin(Math.PI * s)) ** 0.3 * 0.012)], "load", e)
        for (const s0 of [0, 0.5]) cargo([s0, s0 + 0.055 / comp], band(0, 1, 0.1), (s, t) => [xx(s), lerp(1.56, 3.08, t), side * (w + 0.035)], "chrome", e)
        for (let k = 0; k < 8; k++) cargo([0.012 / comp, 0.043 / comp], [0, 1], (s, t) => [xx(s), 1.66 + k * 0.19 + t * 0.03, side * (w + 0.047)], "black", e)
        cargo(band(0, 1, 0.2), [0, 1], (s, t) => [xx(s), lerp(1.44, 1.58, t), side * (w + 0.04)], "black", e)
        cargo(band(0, 1, 0.2), [0, 1], (s, t) => [xx(s), lerp(3.06, 3.18, t), side * (w + 0.04)], "chrome", e)
        cargo(band(0, 1, 0.2), [0, 0.5, 1], (s, t) => [xx(s), lerp(1.98, 2.2, t), side * (w + 0.024)], "paintwork", e)
        // Reflectors on the skirt.
        cargo([0.3, 0.62], [0, 1], (s, t) => [xx(s), lerp(1.48, 1.53, t), side * (w + 0.046)], "taillight", e)
      }
      cargo(band(0, 1, 0.14 / comp), band(-1, 1, 0.14), (s, v) => [xx(s), 3.16 + 0.025 * (1 - v * v), v * (w + 0.02)], "load", e)
      cargo([0, 0.06 / comp], band(-1, 1, 0.25), (s, v) => [xx(s), 3.2 + 0.01 * (1 - v * v), v * w], "chrome", e)
      cargo(band(0, 1, 0.25), band(-1, 1, 0.5), (s, v) => [xx(s), 1.5, v * w], "dark", e)
    }
    // Front wall.
    cargo(band(-1, 1, 0.1), band(0, 1, 0.08), (v, t) => [m.x[5], lerp(1.5, 3.16, t), v * w], "load", 4)
    // Rear mouth: only the frame. The leaves are separate pieces, drawn from the box's state.
    const xp = m.x[0]
    for (const side of [-1, 1]) {
      cargo([0.985, 1.02], band(0, 1, 0.12), (u, t) => [xp - 0.02, lerp(1.5, 3.18, t), side * u * w], "chrome", 0)
      cargo([0.62, 0.86], [0, 1], (u, t) => [xp - 0.03, 1.4 + t * 0.09, side * u * w], "taillight", 0)
    }
    cargo(band(-1, 1, 0.2), [0, 1], (v, t) => [xp - 0.03, lerp(3.06, 3.19, t), v * w], "chrome", 0)
    // Fenders and mud flaps.
    for (const [xa, z0] of [[m.axisF, m.gauge + 0.02], [m.axisT, m.gauge - 0.1]]) for (const side of [-1, 1]) {
      chassis(band(0.12, Math.PI - 0.12, 0.14), [0, 0.5, 1], (a, t) => [xa - Math.cos(a) * (RArc + 0.07), m.radius + Math.sin(a) * (RArc + 0.07), side * (z0 + t * 0.4)], "black")
      chassis(band(0.12, Math.PI - 0.12, 0.14), [0, 1], (a, t) => [xa - Math.cos(a) * (RArc + 0.07 - t * 0.1), m.radius + Math.sin(a) * (RArc + 0.07 - t * 0.1), side * (z0 + 0.4)], "black")
      if (xa < 0) chassis([0, 1], band(0, 1, 0.2), (u, t) => [xa - RArc - 0.1, lerp(0.3, 0.95, t), side * (z0 + u * 0.4)], "black")
    }
    // Side tanks.
    for (const side of [-1, 1]) C.solid(new THREE.CylinderGeometry(0.27, 0.27, 1.1, 20).rotateZ(Math.PI / 2).translate(-0.1, 0.72, side * 0.98), "chrome", A.hull)
  }

  // Details: mirrors, door handles, roof sensor.
  const eCowl = m.x[cabB]
  for (const side of [-1, 1]) {
    const esp = new THREE.SphereGeometry(1, 10, 8).scale(0.09, 0.07, truck ? 0.09 : 0.13)
    const y = m.waist[cabB] + (truck ? 0.45 : 0.11), z = side * (m.width[cabB] + (truck ? 0.2 : 0.1))
    esp.translate(eCowl - 0.14, y, z)
    C.solid(esp, "paintwork", A.hull)
    C.solid(new THREE.BoxGeometry(0.06, 0.035, 0.16).translate(eCowl - 0.13, y - 0.05, z - side * 0.1), "black", A.hull)
    if (doorE.exists && !truck) {
      const hz = side * (profile(doorE.x0 + 0.2).w * 1.022)
      C.solid(new THREE.BoxGeometry(0.17, 0.026, 0.02).translate(doorE.x0 + 0.2, lerp(doorE.high0, doorE.low0, 0.2), hz), "chrome", A.piece(side < 0 ? 2 : 3))
    }
  }
  {
    const e = truck ? 6 : Math.max(m.r0, Math.min(cabB - 2, m.r0 + 1))
    const x = (m.tx[e] + m.tx[e + 1]) / 2, y = (m.ty[e] + m.ty[e + 1]) / 2 + 0.05
    const am = (px, py, pz) => A.roof(px, py, pz, e)
    C.solid(new THREE.CylinderGeometry(0.17, 0.2, 0.06, 20).translate(x, y + 0.03, 0), "black", am)
    C.solid(new THREE.CylinderGeometry(0.125, 0.125, 0.028, 20, 1, true).translate(x, y + 0.074, 0), "sensor", am)
    C.solid(new THREE.CylinderGeometry(0.1, 0.13, 0.075, 20).translate(x, y + 0.125, 0), "black", am)
  }

  // Interior: leather seats with headrests, console and dashboard.
  if (!truck) {
    const x0 = m.x[cabA] + 0.3, x1 = m.x[cabB] - 0.25
    const middle = doorE.exists ? (doorE.x0 + doorE.x1) / 2 : lerp(x0, x1, 0.55)
    const bench = (x, z, width) => {
      const y = m.waist[3] - 0.22
      C.solid(new THREE.BoxGeometry(0.15, 0.58, width, 1, 3, 2).rotateZ(0.22).translate(x - 0.2, y + 0.1, z), "bench", A.hull)
      C.solid(new THREE.BoxGeometry(0.11, 0.17, width * 0.5).rotateZ(0.12).translate(x - 0.3, y + 0.48, z), "bench", A.hull)
      C.solid(new THREE.BoxGeometry(0.5, 0.14, width, 2, 1, 2).translate(x + 0.04, y - 0.22, z), "bench", A.hull)
    }
    for (const z of [-0.46, 0.46]) bench(middle + 0.1, z, 0.46)
    if (kind !== 1 && middle - 0.75 > x0) for (const z of [-0.4, 0.4]) bench(middle - 0.65, z, 0.66)
    C.solid(new THREE.BoxGeometry(x1 - x0, 0.22, 0.14, 6, 1, 1).translate((x0 + x1) / 2, m.waist[3] - 0.4, 0), "black", A.hull)
    C.solid(new THREE.BoxGeometry(0.22, 0.14, 1.5, 1, 1, 4).translate(x1 + 0.1, m.waist[cabB] - 0.04, 0), "black", A.hull)
  }

  // What shows through the gaps and when the hood comes off: engine, radiator, firewall.
  {
    const piece = (geo, mat, x, y, z) => C.solid(geo.translate(x, y, z), mat, A.hull)
    const Cx = (a, b, c) => new THREE.BoxGeometry(a, b, c, Math.ceil(a / 0.12), Math.ceil(b / 0.12), Math.ceil(c / 0.12))
    const nose = m.x[m.n - 1], cowl = truck ? m.x[6] : m.x[m.r1]
    const width = m.width[m.n - 2], y0 = m.floorTop[m.n - 2], y1 = m.waist[m.n - 2]
    const high = y1 - y0, middle = (cowl + nose) / 2, comp = nose - cowl
    piece(Cx(comp * 0.4, high * 0.55, width * 0.75), "engine", middle - 0.05, y0 + high * 0.33, 0)
    piece(Cx(comp * 0.34, 0.07, width * 0.34), "chrome", middle - 0.05, y0 + high * 0.66, 0)
    for (let i = 0; i < 4; i++) {
      const x = middle - 0.05 + (i - 1.5) * comp * 0.085
      piece(new THREE.TorusGeometry(0.17, 0.028, 6, 14, Math.PI).rotateY(Math.PI / 2), "chrome", x, y0 + high * 0.55, 0.1)
      piece(new THREE.CylinderGeometry(0.022, 0.022, 0.09, 8), "black", x, y0 + high * 0.74, -0.14)
    }
    piece(Cx(0.24, 0.2, 0.2), "black", middle - comp * 0.2, y0 + high * 0.55, -width * 0.6)
    piece(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 14), "load", middle + comp * 0.05, y0 + high * 0.55, width * 0.62)
    piece(Cx(0.07, high * 0.62, width * 1.25), "engine", nose - 0.2, y0 + high * 0.45, 0)
    for (let i = -6; i <= 6; i++) piece(Cx(0.02, high * 0.58, 0.014), "black", nose - 0.155, y0 + high * 0.45, i * width * 0.095)
    piece(new THREE.TorusGeometry(high * 0.24, 0.022, 6, 20).rotateY(Math.PI / 2), "black", nose - 0.27, y0 + high * 0.45, 0)
    piece(Cx(0.05, high * 0.75, width * 1.75), "dark", cowl - 0.02, y0 + high * 0.45, 0)
    // Frame rails and floor, so the ground is not visible through the car.
    for (const z of [-0.45, 0.45]) piece(Cx(comp * 0.95, 0.11, 0.09), "engine", middle, y0 + 0.1, z)
    for (const side of [-1, 1]) C.grid(band(m.x[1], m.x[m.n - 2], 0.18), [0, 0.5, 1], (x, t) => [x, soft(m.x, m.floorTop, x) + 0.1, side * t * (soft(m.x, m.width, x) - 0.34)], () => "dark", A.hull)
    if (!truck) piece(Cx(0.05, m.waist[0] - m.floorTop[0] - 0.14, m.width[0] * 1.6), "dark", m.x[cabA] - 0.02, (m.waist[0] + m.floorTop[0]) / 2 + 0.05, 0)
  }

  // Joins everything: a single vertex set, one index group per material.
  const index = [], groups = [], panes = []
  MATERIALS.forEach((name, mi) => {
    const ini = index.length
    if (name === "glass") C.panes.forEach((t, j) => { if (t) { panes[j] = [index.length, t.length]; index.push(...t) } })
    index.push(...C.tri[name])
    if (index.length > ini) groups.push([ini, index.length - ini, mi])
  })
  const n = C.pos.length / 3, noise = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const x = C.pos[i * 3], y = C.pos[i * 3 + 1], z = C.pos[i * 3 + 2]
    for (let c = 0; c < 3; c++) noise[i * 3 + c] = (noise3(x * 4.3 + c * 17.1, y * 4.3, z * 4.3) * 0.1 + noise3(x * 11 + c * 5.3, y * 11, z * 11) * 0.038) * (c === 1 ? 0.8 : 1)
  }
  const rest = Float32Array.from(C.pos)
  const { join, weld: softs } = weld(C)
  const molding = reserveSkin({ vi: C.vi, vw: C.vw, noise, join, weld: softs, rep: rest, amp: C.amp, idx: index })
  return { m, molding, index: Uint32Array.from(index), groups, panes, n, rest }
}

// --- materials that age: scratched paint, exposed metal and soot ---
const NOISE = /* glsl */`
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float r3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }`

function age(material, soot, paint) {
  material.onBeforeCompile = s => {
    s.uniforms.uSoot = soot.howMuch; s.uniforms.uFocus = soot.where
    s.vertexShader = "attribute vec3 havoc; attribute vec3 rest; varying vec3 vE; varying vec3 vR;\n" +
      s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vE = havoc; vR = rest;")
    s.fragmentShader = `uniform float uSoot, uFocus; varying vec3 vE; varying vec3 vR;\n${NOISE}\n` + s.fragmentShader
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        float grain = r3(vR * 11.0) * 0.65 + r3(vR * 37.0) * 0.35;
        // Metal shows on the crests of the folds; scratches run along the car.
        float exposed = ${paint ? "smoothstep(0.35, 0.75, vE.x) * smoothstep(0.66, 0.72, grain + max(vE.y, 0.0) * 0.12)" : "0.0"};
        float scratch = ${paint ? "smoothstep(0.12, 0.45, vE.x) * smoothstep(0.76, 0.84, r3(vR * vec3(2.6, 70.0, 70.0)))" : "0.0"};
        float nu = max(exposed, scratch);
        float soot = clamp(uSoot * 1.9 - abs(vR.x - uFocus) * 0.26 + (r3(vR * 4.0) - 0.5) * 0.9 + (grain - 0.5) * 0.3, 0.0, 1.0) * step(0.001, uSoot);
        diffuseColor.rgb *= 1.0 - vE.x * (0.22 - 0.2 * vE.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.34, 0.36), nu);
        roughnessFactor = mix(roughnessFactor + vE.x * 0.14, 0.38, nu);
        metalnessFactor = mix(metalnessFactor, 0.95, nu);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.005, 0.0045), soot);
        roughnessFactor = mix(roughnessFactor, 0.93, soot);
        metalnessFactor = mix(metalnessFactor, 0.08, soot);`)
      // Rim light: the car's outline stands out from the dusk background.
      .replace("#include <opaque_fragment>", `
        outgoingLight += vec3(0.42, 0.55, 1.0) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0) * 0.42 * (1.0 - soot * 0.7);
        #include <opaque_fragment>`)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= (1.0 - nu) * (1.0 - soot) * (1.0 - vE.x * 0.6);
        #endif`)
  }
  material.customProgramCacheKey = () => "age" + paint
  return material
}

/** A headlight that dazzles from the front and almost vanishes from the side. */
function directional(material, front) {
  material.onBeforeCompile = s => {
    s.uniforms.uFront = front
    s.vertexShader = "varying vec3 vWorld;\n" + s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;")
    s.fragmentShader = "uniform vec3 uFront; varying vec3 vWorld;\n" + s.fragmentShader
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance *= 0.1 + 0.9 * pow(max(dot(uFront, normalize(cameraPosition - vWorld)), 0.0), 3.0);")
  }
  material.customProgramCacheKey = () => "directional"
  return material
}

/** Cargo crate: 8 nodes, drawn straight from their positions. The texture also serves the cargo in the box. */
function makeBoxes() {
  const c = document.createElement("canvas"); c.width = c.height = 128
  const g = c.getContext("2d")
  g.fillStyle = "#8a6236"; g.fillRect(0, 0, 128, 128)
  g.strokeStyle = "#3a2612"; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118)
  g.lineWidth = 7; g.beginPath(); g.moveTo(8, 120); g.lineTo(120, 8); g.stroke()
  g.lineWidth = 2; for (let y = 24; y < 128; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke() }
  g.fillStyle = "#c8102e"; g.beginPath(); g.moveTo(64, 34); g.bezierCurveTo(72, 52, 86, 62, 86, 76); g.arc(64, 76, 22, 0, Math.PI); g.bezierCurveTo(42, 62, 56, 52, 64, 34); g.fill()
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshStandardMaterial({ map: map, roughness: 0.75, side: THREE.DoubleSide, flatShading: true })
  const mold = new THREE.BoxGeometry(1, 1, 1)
  const fresh = () => {
    const geo = mold.clone(), base = mold.attributes.position.array
    const mesh = new THREE.Mesh(geo, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false
    return {
      obj: mesh,
      refresh(nodes) {
        const p = geo.attributes.position.array
        for (let v = 0; v < p.length; v += 3) {
          // Node = x + 2y + 4z, with each bit 0 or 1.
          const i = (base[v] > 0) + 2 * (base[v + 1] > 0) + 4 * (base[v + 2] > 0)
          p[v] = nodes[i * 3]; p[v + 1] = nodes[i * 3 + 1]; p[v + 2] = nodes[i * 3 + 2]
        }
        geo.attributes.position.needsUpdate = true
      },
      dispose() { geo.dispose() },
    }
  }
  fresh.material = material
  return fresh
}

/** Doors and cargo of the truck box. The numbers mirror the `B_*` fields of cargo.blood. */
function makeCargo(texture) {
  const sheet = new THREE.MeshStandardMaterial({ color: 0x9da2ab, roughness: 0.5, metalness: 0.5 })
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.25, metalness: 1 })
  const black = new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.55, metalness: 0.3 })
  const block = (mat, x, y, z, px, py, pz) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat)
    o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true
    return o
  }
  const boxGeo = new THREE.BoxGeometry(0.58, 0.58, 0.58)
  return () => {
    const group = new THREE.Group()
    const doors = [0, 1].map(l => {
      const outside = l === 0 ? 1 : -1 // which way the leaf extends from the hinge
      const pivot = new THREE.Group(), leaf = new THREE.Group()
      leaf.add(block(sheet, 0.05, 1.5, 1.17, 0, 0, 0))
      for (const z of [-0.25, 0.25]) leaf.add(block(chrome, 0.04, 1.56, 0.035, -0.05, 0, z))
      for (const y of [-0.55, 0, 0.55]) leaf.add(block(black, 0.035, 0.09, 0.18, -0.04, y, -outside * 0.5))
      // The latch, near the middle.
      leaf.add(block(black, 0.07, 0.09, 0.2, -0.065, -0.2, outside * 0.46))
      // The small parts cast no shadow of their own: the leaf's is enough.
      leaf.children.slice(1).forEach(o => (o.castShadow = false))
      pivot.add(leaf); group.add(pivot)
      return { pivot, leaf, outside }
    })
    const boxes = Array.from({ length: 8 }, () => {
      const o = new THREE.Mesh(boxGeo, texture); group.add(o)
      return o
    })
    const fr = new THREE.Vector3(), ci = new THREE.Vector3(), side = new THREE.Vector3(), base = new THREE.Matrix4()
    const q = new THREE.Quaternion(), turn = new THREE.Quaternion(), AXIS_Y = new THREE.Vector3(0, 1, 0)
    return {
      group,
      refresh(m, b) {
        if (!m[b]) return
        fr.set(m[b + 14], m[b + 15], m[b + 16]); ci.set(m[b + 17], m[b + 18], m[b + 19]); side.crossVectors(fr, ci)
        q.setFromRotationMatrix(base.makeBasis(fr, ci, side))
        doors.forEach(({ pivot, leaf, outside }, l) => {
          if (m[b + 2] & (1 << l)) {
            // Torn off: spins in the air and lies down on the ground.
            const s = b + 26 + l * 8, ground = m[s + 1] < 0.12
            leaf.position.set(0, 0, 0)
            pivot.position.set(m[s], m[s + 1], m[s + 2])
            pivot.rotation.set(ground ? 0 : m[s + 6] * 0.6, m[s + 6], ground ? Math.PI / 2 : m[s + 6] * 0.4)
            return
          }
          leaf.position.set(0, 0.73, outside * 0.6)
          pivot.position.set(m[b + 20 + l * 3], m[b + 21 + l * 3], m[b + 22 + l * 3])
          pivot.quaternion.copy(q).multiply(turn.setFromAxisAngle(AXIS_Y, -outside * m[b + 4 + l]))
        })
        // Closed box: nobody sees the cargo, and it costs no drawing or shadow.
        const isOpen = m[b + 2] || m[b + 4] > 0.02 || m[b + 5] > 0.02
        boxes.forEach((o, i) => {
          o.visible = !!isOpen && !!(m[b + 3] & (1 << i))
          const p = b + 42 + i * 9
          o.position.set(m[p + 6], m[p + 7], m[p + 8]); o.quaternion.copy(q)
        })
      },
    }
  }
}

// --- wheels ---
function wheelGeos(radius, width) {
  const profile = []
  const P = (r, y) => profile.push(new THREE.Vector2(r, y))
  const h = width / 2, ri = radius * 0.66
  P(ri, -h * 0.8); P(ri + 0.04, -h); P(radius - 0.075, -h * 1.04); P(radius - 0.02, -h * 0.9); P(radius, -h * 0.68)
  for (const y of [-0.36, 0.0, 0.36]) { P(radius, h * (y - 0.09)); P(radius - 0.018, h * (y - 0.06)); P(radius - 0.018, h * (y + 0.04)); P(radius, h * (y + 0.07)) }
  P(radius, h * 0.68); P(radius - 0.02, h * 0.9); P(radius - 0.075, h * 1.04); P(ri + 0.04, h); P(ri, h * 0.8)
  const tire = new THREE.LatheGeometry(profile, 36).rotateX(Math.PI / 2)
  const rim = [
    new THREE.TorusGeometry(ri * 0.985, 0.017, 8, 36).translate(0, 0, h * 0.82),
    new THREE.CylinderGeometry(ri, ri, width * 0.82, 28, 1, true).rotateX(Math.PI / 2),
    new THREE.CylinderGeometry(ri * 0.24, ri * 0.28, 0.07, 16).rotateX(Math.PI / 2).translate(0, 0, h * 0.76),
  ]
  for (let i = 0; i < 5; i++) for (const d of [-0.13, 0.13]) {
    const radiusG = new THREE.BoxGeometry(ri * 0.085, ri * 0.82, 0.035)
    radiusG.translate(0, ri * 0.56, 0).rotateZ(d * 0.55).translate(Math.sin(d) * ri * 0.1, 0, h * 0.74).rotateZ(i * Math.PI * 2 / 5 + d * 0.9)
    rim.push(radiusG)
  }
  const disc = new THREE.CylinderGeometry(ri * 0.74, ri * 0.74, 0.025, 28).rotateX(Math.PI / 2).translate(0, 0, h * 0.32)
  const depth = new THREE.CircleGeometry(ri, 28).translate(0, 0, h * 0.12)
  const caliper = new THREE.BoxGeometry(ri * 0.34, ri * 0.5, 0.06).translate(-ri * 0.55, 0, h * 0.42)
  return { tire, rim: mergeGeometries(rim), disc, depth, caliper }
}

const rubber = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.82, metalness: 0 })
const connect = new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.24, metalness: 1 })
const discMat = new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.45, metalness: 0.9 })
const caliperMat = new THREE.MeshStandardMaterial({ color: 0xc4122c, roughness: 0.4, metalness: 0.3 })
const backgroundMat = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 1, side: THREE.DoubleSide })
connect.side = THREE.DoubleSide

function shared(cfg) { return new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...cfg }) }

export function factory(envMap) {
  const common = {
    glass: shared({ color: 0x0c141c, metalness: 0.55, roughness: 0.03, transparent: true, opacity: 0.72, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false }),
    dark: shared({ color: 0x0b0c0f, roughness: 0.92, metalness: 0.1 }),
    engine: shared({ color: 0x4a4d54, roughness: 0.42, metalness: 0.85 }),
    bench: shared({ color: 0x8a5a3c, roughness: 0.6, metalness: 0.05, emissive: 0x140a06 }),
    sensor: shared({ color: 0x03161c, emissive: 0x22d8ff, emissiveIntensity: 2.2 }),
  }
  const boxes = makeBoxes(), freshCargo = makeCargo(boxes.material)
  const models = [], wheels = []
  const model = t => (models[t] ??= build(t))
  const slots = [] // wasm outputs reused between scenes

  function create(kind, color, slot) {
    const md = model(kind)
    const geo = new THREE.BufferGeometry()
    const pos = new Float32Array(md.n * 3), nor = new Float32Array(md.n * 3), col = new Float32Array(md.n * 3)
    for (const [name, arr] of [["position", pos], ["normal", nor], ["havoc", col]]) geo.setAttribute(name, new THREE.BufferAttribute(arr, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute("rest", new THREE.BufferAttribute(md.rest, 3))
    const soot = { howMuch: { value: 0 }, where: { value: md.m.x[md.m.n - 2] } }, front = { value: new THREE.Vector3(1, 0, 0) }
    geo.setIndex(new THREE.BufferAttribute(md.index.slice(), 1).setUsage(THREE.DynamicDrawUsage))
    for (const g of md.groups) geo.addGroup(...g)
    const own = {
      paintwork: age(shared({ color: color, metalness: 0.62, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.16, envMapIntensity: 1.35 }), soot, true),
      headlight: directional(shared({ color: 0x8d949c, emissive: 0xdfeaff, emissiveIntensity: 1.5 }), front),
      taillight: shared({ color: 0x40050a, emissive: 0xff1228, emissiveIntensity: 2.4 }),
      black: age(shared({ color: 0x0d0e11, roughness: 0.55, metalness: 0.2 }), soot, false),
      chrome: age(shared({ color: 0xdfe4ea, roughness: 0.2, metalness: 1 }), soot, false),
      load: age(shared({ color: 0xaeb2ba, roughness: 0.44, metalness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.2 }), soot, true),
    }
    const mats = MATERIALS.map(n => own[n] ?? common[n])
    const mesh = new THREE.Mesh(geo, mats)
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false

    wheels[kind] ??= [wheelGeos(md.m.radius, kind === 3 ? 0.34 : kind === 1 ? 0.29 : 0.25), kind === 3 ? wheelGeos(md.m.radius, 0.52) : null]
    const rs = [0, 1, 2, 3].map(r => {
      const g = wheels[kind][r >= 2 && wheels[kind][1] ? 1 : 0]
      const group = new THREE.Group(), turn = new THREE.Group(), face = new THREE.Group()
      const tire = new THREE.Mesh(g.tire, rubber); tire.castShadow = true
      face.add(tire, new THREE.Mesh(g.rim, connect), new THREE.Mesh(g.disc, discMat), new THREE.Mesh(g.depth, backgroundMat))
      if (r % 2 === 0) face.rotation.y = Math.PI
      turn.add(face)
      const caliper = new THREE.Mesh(g.caliper, caliperMat)
      caliper.position.z = 0; if (r % 2 === 0) caliper.rotation.y = Math.PI
      group.add(turn, caliper)
      return { group, turn, ang: Math.random() * 6 }
    })
    const obj = new THREE.Group()
    obj.add(mesh, ...rs.map(r => r.group))
    const cargo = kind === 3 ? freshCargo() : null
    if (cargo) obj.add(cargo.group)
    slot = slots[slot] ??= reserveOutput(40000)
    if (md.n > 40000) throw new Error(`mesh with ${md.n} vertices`)
    let glasses = 0
    return {
      kind, md, obj, mesh, wheels: rs, own, color: new THREE.Color(color), soot, front, cargo,
      refresh(node0) {
        skin(md.molding, slot, node0, pos, nor, col)
        geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = geo.attributes.havoc.needsUpdate = true
      },
      panes(mask) {
        if (mask === glasses) return
        glasses = mask
        const ix = geo.index.array
        md.panes.forEach((j, i) => {
          if (!j) return
          const [ini, n] = j
          if (mask & (1 << i)) ix.fill(0, ini, ini + n)
          else ix.set(md.index.subarray(ini, ini + n), ini)
        })
        geo.index.needsUpdate = true
      },
      dispose() { geo.dispose(); Object.values(own).forEach(m => m.dispose()) },
    }
  }
  /** The whole car, stopped and translucent: the shadow of what is about to be launched. */
  const ghosts = [], holo = new THREE.MeshBasicMaterial({ color: 0xff3a5c, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending })
  function ghost(kind) {
    if (ghosts[kind]) return ghosts[kind]
    const md = model(kind), geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.BufferAttribute(md.rest, 3))
    geo.setIndex(new THREE.BufferAttribute(md.index.slice(), 1))
    const g = new THREE.Group()
    g.add(new THREE.Mesh(geo, holo), new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), new THREE.LineBasicMaterial({ color: 0xff8095, transparent: true, opacity: 0.5, depthWrite: false })))
    const wheel = new THREE.CylinderGeometry(md.m.radius, md.m.radius, 0.28, 24).rotateX(Math.PI / 2)
    for (const x of [md.m.axisF, md.m.axisT]) for (const z of [-md.m.gauge, md.m.gauge]) { const r = new THREE.Mesh(wheel, holo); r.position.set(x, md.m.radius, z); g.add(r) }
    return (ghosts[kind] = g)
  }
  return { create, model, ghost, box: boxes }
}
