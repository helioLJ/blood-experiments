// The sound lives here: a second instance of the same .wasm, inside the audio thread.
// The code becomes a Blob URL (the page opens via file://), which is why it is a string.
export const SOURCE = `
class Piano extends AudioWorkletProcessor {
  constructor(o) {
    super()
    const b = this.b = new WebAssembly.Instance(new WebAssembly.Module(o.processorOptions.wasm), {}).exports
    b.__wasm_call_ctors?.()
    const alloc = n => b.blood_alloc(n, 16) >>> 0
    this.TE = b.piano_state_size(); this.TA = b.piano_schedule_size()
    this.est = alloc(this.TE * 4); this.ag = alloc(this.TA * 4); this.l = alloc(128 * 4); this.r = alloc(128 * 4)
    new Float32Array(b.memory.buffer, this.ag, this.TA).fill(0)
    b.piano_prepare(this.est, this.TE, sampleRate)
    this.playing = 0; this.vel = 1; this.n = 0; this.id = 0
    this.port.onmessage = e => this.receive(e.data)
  }
  receive(m) {
    const b = this.b, e = this.est, T = this.TE
    if (m.kind === "schedule") {
      b.piano_silence(e, T)
      new Float32Array(b.memory.buffer, this.ag, this.TA).set(m.data)
      b.piano_seek(e, T, this.ag, this.TA, m.t); this.id = m.id
    } else if (m.kind === "go") { b.piano_seek(e, T, this.ag, this.TA, m.t); this.id = m.id }
    else if (m.kind === "play") {
      this.playing = m.on ? 1 : 0; this.id = m.id
      if (m.on) b.piano_seek(e, T, this.ag, this.TA, m.t); else b.piano_silence(e, T)
    }
    else if (m.kind === "teach") b.piano_teach(e, T, m.on ? 1 : 0, m.limit)
    else if (m.kind === "vel") this.vel = m.v
    else if (m.kind === "key") b.piano_key(e, T, m.midi, m.force)
    else if (m.kind === "loose") b.piano_loose(e, T, m.midi)
    else if (m.kind === "pedal") b.piano_pedal_alive(e, T, m.on ? 1 : 0)
  }
  process(_, exits) {
    const [L, R] = exits[0], b = this.b
    b.piano_block(this.est, this.TE, this.ag, this.TA, this.playing, this.vel, this.l, L.length, this.r, L.length)
    L.set(new Float32Array(b.memory.buffer, this.l, L.length))
    R?.set(new Float32Array(b.memory.buffer, this.r, L.length))
    if (++this.n % 6 === 0) this.port.postMessage({ pos: b.piano_position(this.est, this.TE), when: currentTime + L.length / sampleRate, id: this.id })
    return true
  }
}
registerProcessor("piano", Piano)
`
