// bun piano/tools/render.mjs <output_dir>: plays the pieces in wasm, without a speaker, and measures them.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { join, dirname } from "node:path"
import { PIECES } from "../web/pieces.js"
const root = join(dirname(import.meta.dir), ".."), output = process.argv[2] || "."
mkdirSync(output, { recursive: true })
const { exports: b } = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(root, "bin/piano.wasm"))), {})
b.__wasm_call_ctors?.()
const SR = 48000, N = 128
const alloc = n => b.blood_alloc(n, 16) >>> 0
const f32 = (p, n) => new Float32Array(b.memory.buffer, p, n)
const TE = b.piano_state_size(), TA = b.piano_schedule_size()
const est = alloc(TE * 4), ag = alloc(TA * 4), l = alloc(N * 4), r = alloc(N * 4), data = alloc(70000)
function load(piece) {
  const bytes = Buffer.from(piece.data, "base64")
  new Uint8Array(b.memory.buffer, data, bytes.length).set(bytes)
  const n = b.piano_arrange(data, bytes.length, ag, TA)
  b.piano_prepare(est, TE, SR)
  b.piano_seek(est, TE, ag, TA, 0)
  return n
}
function wav(name, L, R) {
  const n = L.length, buf = Buffer.alloc(44 + n * 4)
  buf.write("RIFF"); buf.writeUInt32LE(36 + n * 4, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28)
  buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 4, 40)
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4)
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4)
  }
  writeFileSync(join(output, name), buf)
}
let worst = 0
for (const [idx, piece] of PIECES.entries()) {
  const notes = load(piece), a = f32(ag, TA), dur = a[2]
  const total = Math.ceil((dur + 6) * SR / N) * N, L = new Float32Array(total), R = new Float32Array(total)
  let maxVoices = 0
  const t0 = performance.now()
  for (let i = 0; i < total; i += N) {
    b.piano_block(est, TE, ag, TA, 1, 1, l, N, r, N)
    L.set(f32(l, N), i); R.set(f32(r, N), i)
    if (i % 4800 === 0) maxVoices = Math.max(maxVoices, b.piano_sounding(est, TE))
  }
  const cpu = (performance.now() - t0) / 1000
  let peakLevel = 0, sum = 0, dc = 0, jump = 0, tail = 0
  for (let i = 0; i < total; i++) {
    peakLevel = Math.max(peakLevel, Math.abs(L[i]), Math.abs(R[i])); sum += L[i] * L[i]; dc += L[i]
    if (i) jump = Math.max(jump, Math.abs(L[i] - L[i - 1]))
    if (i > total - SR / 2) tail = Math.max(tail, Math.abs(L[i]))
    if (!Number.isFinite(L[i])) throw Error("NaN at " + i)
  }
  worst = Math.max(worst, peakLevel)
  console.log(`${piece.id.padEnd(10)} notes ${notes} dur ${dur.toFixed(1)}s peakLevel ${peakLevel.toFixed(3)} rms ${Math.sqrt(sum / total).toFixed(3)} dc ${(dc / total).toExponential(1)} largest step ${jump.toFixed(3)} end ${tail.toExponential(1)} voices ${maxVoices} sounding at the end ${b.piano_sounding(est, TE)} cpu ${(100 * cpu / (total / SR)).toFixed(1)}%`)
  const first = []
  for (let k = 0; k < 8; k++) { const o = 8 + k * 6; first.push(`${a[o + 2]}@${a[o].toFixed(2)}`) }
  console.log("   first:", first.join(" "))
  wav(piece.id + ".wav", L, R)
  const f = spawnSync("ffmpeg", ["-nostats", "-i", join(output, piece.id + ".wav"), "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr
  const end = f.slice(f.lastIndexOf("Summary:"))
  const v = re => end.match(re)?.[1]
  console.log(`   LUFS ${v(/I:\s+(-?[\d.]+)/)}  LRA ${v(/LRA:\s+(-?[\d.]+)/)} LU  true peak ${v(/Peak:\s+(-?[\d.]+)/)} dBFS`)
}
