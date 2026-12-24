// The bridge to the .wasm: JS owns the memory and lends the world's two slices.
import { load } from "../../tools/blood.js"
export const { b, alloc, size } = load()
export const H = 0.0005 // fixed physics step

const SIZE_F = b.crash_size_f(), SIZE_K = b.crash_size_k()
const pf = alloc(SIZE_F * 4), pk = alloc(SIZE_K * 4), pmapa = alloc(19 * 4)
b.crash_map(pmapa, 19)
const [M_NODES, NODE_F, M_CARS, CAR_F, K_NODES, NODE_K, K_CARS, CAR_K, M_BLOCKS, BLOCK_F, M_EVENTS, EVENT_F, MAX_CARS, , , , , M_CARGO, CARGO_F] =
  new Uint32Array(b.memory.buffer, pmapa, 19)
export const L = { M_NODES, NODE_F, M_CARS, CAR_F, K_NODES, NODE_K, K_CARS, CAR_K, M_BLOCKS, BLOCK_F, M_EVENTS, EVENT_F, MAX_CARS, M_CARGO, CARGO_F }

// memory.grow swaps the buffer, so the views are rebuilt when that happens.
let _f = null, _k = null
export const F = () => (_f && _f.buffer === b.memory.buffer ? _f : (_f = new Float32Array(b.memory.buffer, pf, SIZE_F)))
export const K = () => (_k && _k.buffer === b.memory.buffer ? _k : (_k = new Uint32Array(b.memory.buffer, pk, SIZE_K)))
F().fill(0); K().fill(0)

export const zero = () => b.crash_zero(pf, SIZE_F, pk, SIZE_K)
export const car = (kind, x, z, ang, vel) => b.crash_car(pf, SIZE_F, pk, SIZE_K, kind, x, z, ang, vel)
export const block = (x, y, z, hx, hy, hz, turn, ramp, visual) => b.crash_block(pf, SIZE_F, pk, SIZE_K, x, y, z, hx, hy, hz, turn, ramp, visual)
export const step = n => b.crash_step(pf, SIZE_F, pk, SIZE_K, H, n)
export const detonateCar = c => b.crash_detonate(pf, SIZE_F, pk, SIZE_K, c)
export const recycle = (c, x, z, ang, vel) => b.crash_recycle(pf, SIZE_F, pk, SIZE_K, c, x, z, ang, vel)
/** 0 never, 1 rare, 2 normal, 3 always; derby: the cars hunt each other. */
export const adjust = (explosions, derby) => { const m = F(); m[3] = explosions; m[4] = derby ? 1 : 0 }
/** A car launched by someone does not brake: it goes straight for the target. */
export const withoutBrake = i => { K()[L.K_CARS + i * L.CAR_K + 15] = 1 }
export const nCars = () => K()[0]
export const nNodes = () => K()[1]

export function events() {
  const k = K(), m = F(), list = []
  for (let i = 0; i < k[5]; i++) {
    const p = M_EVENTS + i * EVENT_F
    list.push({ kind: m[p], x: m[p + 1], y: m[p + 2], z: m[p + 3], a: m[p + 4], b: m[p + 5], force: m[p + 7] })
  }
  k[5] = 0
  return list
}

export function mold(kind) {
  const p = alloc(156 * 4)
  b.crash_mold(kind, p, 156)
  const o = new Float32Array(b.memory.buffer, p, 156).slice()
  const n = o[0], v = i => Array.from(o.subarray(i, i + n))
  return {
    n, r0: o[1], r1: o[2], axisF: o[3], axisT: o[4], radius: o[5], gauge: o[6], mass: o[7],
    x: v(8), floorTop: v(18), waist: v(28), width: v(38), tx: Array.from(o.subarray(48, 58)), ty: Array.from(o.subarray(58, 68)), tw: Array.from(o.subarray(68, 78)),
    pieces: Array.from({ length: 6 }, (_, i) => {
      const [exists, x0, x1, z0, z1, low0, low1, high0, high1, nx, nz] = o.subarray(78 + i * 13, 89 + i * 13)
      return { exists: exists > 0, x0, x1, z0, z1, low0, low1, high0, high1, nx, nz }
    }),
  }
}

/** Skin of a mold: indices, weights and creases live in the wasm; each car has its own output. */
export function reserveSkin({ vi, vw, noise, join, weld, rep, amp, idx }) {
  const n = amp.length
  const store = (Kind, data) => { const p = alloc(data.length * 4); new Kind(b.memory.buffer, p, data.length).set(data); return p }
  return {
    n, ni: idx.length,
    pvi: store(Uint32Array, vi), pvw: store(Float32Array, vw), pru: store(Float32Array, noise),
    pju: store(Uint32Array, join), pso: store(Uint32Array, weld), prep: store(Float32Array, rep),
    pamp: store(Float32Array, amp), pix: store(Uint32Array, idx),
  }
}
export function reserveOutput(n) { return { pos: alloc(n * 12), nor: alloc(n * 12), est: alloc(n * 12) } }
export function skin(molding, output, node0, pos, nor, est) {
  const n = molding.n
  b.crash_skin(pf, SIZE_F, node0, molding.pvi, n * 8, molding.pvw, n * 8, molding.pru, n * 3, molding.pju, n, molding.pso, n,
    molding.prep, n * 3, molding.pamp, n, output.pos, n * 3, output.nor, n * 3, output.est, n * 3, molding.pix, molding.ni)
  const mem = b.memory.buffer
  pos.set(new Float32Array(mem, output.pos, n * 3))
  nor.set(new Float32Array(mem, output.nor, n * 3))
  est.set(new Float32Array(mem, output.est, n * 3))
}

// --- scene composition: who takes each slot is decided in Blood ---
const pChosen = alloc(15 * 4), pOut = alloc(15 * 4)
const slice = p => new Float32Array(b.memory.buffer, p, 15)
/** Factory choice of a scene's slots: [{kind, color, kmh}]. */
export function slots(scene) {
  const n = b.crash_slots(scene, pChosen, 15), v = slice(pChosen)
  return Array.from({ length: n }, (_, i) => ({ kind: v[i * 3], color: v[i * 3 + 1], kmh: Math.round(v[i * 3 + 2] / 5) * 5 }))
}
/** Places the cars, stopped, in position; returns [{car, kind, color}] in slot order. */
export function assemble(scene, choice, seed) {
  slice(pChosen).set(choice.flatMap(e => [e.kind, e.color, e.kmh]))
  slice(pOut).fill(-1)
  b.crash_assemble(pf, SIZE_F, pk, SIZE_K, scene, pChosen, 15, seed, pOut, 15)
  const v = slice(pOut)
  return choice.map((_, i) => ({ car: v[i * 3], kind: v[i * 3 + 1], color: v[i * 3 + 2] })).filter(o => o.car >= 0)
}
export const startNow = () => b.crash_start_now(pf, SIZE_F, pk, SIZE_K)
export const rollKind = (mask, seed) => b.crash_roll(mask, seed)
