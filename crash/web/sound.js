// Synthesized sound, no files. The recipes work both for the speaker (AudioContext)
// and for rendering silently (OfflineAudioContext), which is how loudness is measured.

/** Mixer: input → compressor → gain → soft ceiling → output, with a reverb tail. */
function table(ac) {
  const input = ac.createGain()
  const comp = ac.createDynamicsCompressor()
  comp.threshold.value = -18; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22
  const gain = ac.createGain(); gain.gain.value = VOLUME
  const roof = ac.createWaveShaper()
  roof.curve = Float32Array.from({ length: 2048 }, (_, i) => Math.tanh((i / 1023.5 - 1) * 1.4) / Math.tanh(1.4) * 0.89)
  input.connect(comp).connect(gain).connect(roof).connect(ac.destination)
  // Tail: the street's echo, a noise that dies in 1.8 s.
  const room = ac.createConvolver(), ir = ac.createBuffer(2, ac.sampleRate * 1.8 | 0, ac.sampleRate)
  let s = 7
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c)
    let low = 0
    for (let i = 0; i < d.length; i++) { low += (r() - low) * 0.35; d[i] = low * Math.exp(-i / ac.sampleRate * 3.4) }
  }
  room.buffer = ir
  const back = ac.createGain(); back.gain.value = 0.34
  room.connect(back).connect(comp)

  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = r()
  return { ac, input, room, noise, roof }
}
const VOLUME = 0.46

function connectIn(m, node, echo) {
  node.connect(m.input)
  if (echo) { const g = m.ac.createGain(); g.gain.value = echo; node.connect(g).connect(m.room) }
}
function hiss(m, t, kind, freq, end, vol, dur, q = 0.7, echo = 0.5) {
  const ac = m.ac
  const s = ac.createBufferSource(); s.buffer = m.noise; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4
  const f = ac.createBiquadFilter(); f.type = kind; f.Q.value = q
  f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(end, t + dur)
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  s.connect(f).connect(g); connectIn(m, g, echo); s.start(t, Math.random()); s.stop(t + dur)
}
function tone(m, t, kind, from, to, vol, dur, echo = 0.2) {
  const o = m.ac.createOscillator(); o.type = kind
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur)
  const g = m.ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g); connectIn(m, g, echo); o.start(t); o.stop(t + dur)
}

/** `v` 0..1 is the force; `l` < 1 is slow motion (everything lower and longer). */
export const RECIPES = {
  hit(m, t, v, l) {
    // Bass: the mass coming to a stop.
    tone(m, t, "sine", 120 * l, 34, 1.1 * v, 0.42 / l)
    tone(m, t, "triangle", 70 * l, 30, 0.5 * v, 0.55 / l)
    hiss(m, t, "lowpass", 3400 * l, 160, 0.9 * v, 0.5 / l)
    // Metal: partials that do not match each other, like sheet folding.
    for (const [f, d] of [[317, 0.5], [523, 0.38], [761, 0.42], [1187, 0.26], [1693, 0.2]]) {
      const j = 0.9 + Math.random() * 0.2
      tone(m, t + Math.random() * 0.02, "square", f * j * l, f * j * l * 0.88, 0.055 * v, d / l, 0.7)
      hiss(m, t + Math.random() * 0.03, "bandpass", f * j * 1.7 * l, f * j * l, 0.6 * v, d * 0.7 / l, 16)
    }
    // Cracks of the structure giving way.
    for (let i = 0; i < 7; i++) hiss(m, t + (0.02 + Math.random() * 0.3) / l, "bandpass", (600 + Math.random() * 3000) * l, 300, 0.45 * v, 0.07 / l, 5)
  },
  glass(m, t, v, l) {
    const k = 0.55 + l * 0.45
    hiss(m, t, "highpass", 5600 * k, 3200, 0.42 * v, 0.34 / k)
    for (let i = 0; i < 22; i++) tone(m, t + Math.random() * 0.55 / k, "sine", (3200 + Math.random() * 6000) * k, 2600, 0.045 * v, (0.05 + Math.random() * 0.12) / k, 0.9)
  },
  explosion(m, t, v, l) {
    tone(m, t, "sine", 80 * l, 24, 0.8 * v, 1.5 / l)
    hiss(m, t, "lowpass", 3000 * l, 55, 0.8 * v, 2.2 / l, 0.7, 0.9)
    hiss(m, t + 0.05, "bandpass", 240 * l, 70, 0.55 * v, 1.4 / l)
    hiss(m, t, "highpass", 2500, 1200, 0.18 * v, 0.14)
  },
  fire(m, t, v, l) {
    hiss(m, t, "bandpass", 420 * l, 900 * l, 0.5 * v, 0.9 / l, 0.8)
    for (let i = 0; i < 14; i++) hiss(m, t + Math.random() * 1.4, "highpass", 2000 + Math.random() * 3000, 1500, 0.14 * v, 0.02, 1, 0.1)
  },
}

export function foley() {
  let m = null, tireG, tireF, sizzle, on = false, last = 0, howMany = 0
  function create(ac = new AudioContext()) {
    m = table(ac)
    const f = ac.createBufferSource(); f.buffer = m.noise; f.loop = true
    tireF = ac.createBiquadFilter(); tireF.type = "bandpass"; tireF.frequency.value = 900; tireF.Q.value = 6
    tireG = ac.createGain(); tireG.gain.value = 0
    f.connect(tireF).connect(tireG).connect(m.input); f.start()
    sizzle = f
  }
  /** At most a few sounds at a time: a pileup must not become continuous hiss. */
  function play(name, v, l) {
    if (!on) return
    const t = m.ac.currentTime
    if (t - last > 0.12) { last = t; howMany = 0 }
    if (++howMany > 4) return
    RECIPES[name](m, t, v, l)
  }
  return {
    get on() { return on },
    /** Cuts everything still sounding (and the echo): the old mixer leaves entirely. */
    hush() {
      if (!m) return
      m.roof.disconnect(); sizzle.stop()
      create(m.ac)
    },
    toggle() {
      on = !on
      if (on) { if (!m) create(); m.ac.resume() } else m?.ac.suspend()
      return on
    },
    pause(p) { if (m && on) p ? m.ac.suspend() : m.ac.resume() },
    hit: (f, slow) => play("hit", Math.min(1, f / 20), 0.45 + slow * 0.55),
    glass: slow => play("glass", 1, 0.5 + slow * 0.5),
    explosion: slow => play("explosion", 1, 0.55 + slow * 0.45),
    fire: slow => play("fire", 0.8, 0.6 + slow * 0.4),
    tires(q, slow) {
      if (!on) return
      tireG.gain.setTargetAtTime(Math.min(0.22, q), m.ac.currentTime, 0.05)
      tireF.frequency.setTargetAtTime(500 + 500 * slow, m.ac.currentTime, 0.1)
    },
  }
}

// --- measurement (BS.1770): without playing anything ---
function kWeighting(x) {
  // The standard's coefficients for 48 kHz: treble boost and sub-bass cut.
  const biquad = (e, [b0, b1, b2, a1, a2]) => {
    const s = new Float32Array(e.length)
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    for (let i = 0; i < e.length; i++) { const y = b0 * e[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = e[i]; y2 = y1; y1 = y; s[i] = y }
    return s
  }
  return biquad(biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]),
    [1, -2, 1, -1.99004745483398, 0.99007225036621])
}

/** Renders a sound scene and returns loudness, peak, frequency bands and tail. */
export async function measure(scene = [["hit", 0.05, 1, 1], ["glass", 0.07, 1, 1], ["explosion", 1.6, 1, 1]], seconds = 5) {
  const rate = 48000, ac = new OfflineAudioContext(2, rate * seconds, rate)
  const m = table(ac)
  for (const [name, t, v, l] of scene) RECIPES[name](m, t, v, l)
  const buf = await ac.startRendering()
  const channels = [buf.getChannelData(0), buf.getChannelData(1)]
  const k = channels.map(kWeighting)
  const span = rate * 0.4, step = rate * 0.1
  let maximum = -99
  for (let i = 0; i + span <= k[0].length; i += step) {
    let sum = 0
    for (const c of k) { let q = 0; for (let j = i; j < i + span; j++) q += c[j] * c[j]; sum += q / span }
    maximum = Math.max(maximum, -0.691 + 10 * Math.log10(sum + 1e-12))
  }
  let peak = 0, burst = 0, end = 0
  for (const c of channels) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; if (a >= 0.999) burst++; if (a > 0.003) end = Math.max(end, i) }
  // Energy per band, with simple one-pole filters.
  const band = (from, to) => {
    let a = 0, b = 0, q = 0
    const ka = 1 - Math.exp(-2 * Math.PI * from / rate), kb = 1 - Math.exp(-2 * Math.PI * to / rate)
    for (const v of channels[0]) { a += (v - a) * ka; b += (v - b) * kb; q += (b - a) ** 2 }
    return +(10 * Math.log10(q / channels[0].length + 1e-12)).toFixed(1)
  }
  return {
    lufs: +maximum.toFixed(1), peak: +(20 * Math.log10(peak + 1e-12)).toFixed(1), burst,
    bass: band(20, 150), metal: band(500, 3000), glass: band(5000, 12000), tail: +(end / rate).toFixed(2),
    samples: Array.from(channels[0].subarray(0, rate * seconds), v => Math.round(v * 32767)),
  }
}
