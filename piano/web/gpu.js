// WebGL2 without a library: programs, textures, floating-point targets and the bloom chain.
import screenVert from "./glsl/screen.vert"
import worldFrag from "./glsl/world.frag"
import copyFrag from "./glsl/copy.frag"
import ribbonVert from "./glsl/ribbon.vert"
import ribbonFrag from "./glsl/ribbon.frag"
import smokeFrag from "./glsl/smoke.frag"
import noteVert from "./glsl/note.vert"
import noteFrag from "./glsl/note.frag"
import keyVert from "./glsl/key.vert"
import keyFrag from "./glsl/key.frag"
import frameFrag from "./glsl/frame.frag"
import sparkVert from "./glsl/spark.vert"
import sparkFrag from "./glsl/spark.frag"
import flashVert from "./glsl/flash.vert"
import flashFrag from "./glsl/flash.frag"
import downFrag from "./glsl/down.frag"
import riseFrag from "./glsl/rise.frag"
import finalFrag from "./glsl/final.frag"

const LEVELS = 5

export function create(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" })
  if (!gl) return null
  const float = gl.getExtension("EXT_color_buffer_float")

  function program(vs, fs) {
    const p = gl.createProgram()
    for (const [kind, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(kind)
      gl.shaderSource(s, source); gl.compileShader(s)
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

  // Interleaved attributes from a single buffer; `parts` = sizes of each attribute.
  function ribbon(parts, instanced = true) {
    const gap = gl.createVertexArray(), buf = gl.createBuffer()
    gl.bindVertexArray(gap); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    const step = parts.reduce((a, b) => a + b, 0) * 4
    let where = 0
    parts.forEach((n, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, step, where)
      if (instanced) gl.vertexAttribDivisor(i, 1)
      where += n * 4
    })
    gl.bindVertexArray(null)
    return {
      gap,
      fill(data) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW) },
    }
  }

  function texture(w, h, inner, format, kind) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, kind, null)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    return t
  }
  function target(w, h) {
    const t = float ? texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) : texture(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    return { t, f, w, h }
  }

  const P = {
    world: program(screenVert, worldFrag), copy: program(screenVert, copyFrag), ribbon: program(ribbonVert, ribbonFrag), smoke: program(screenVert, smokeFrag), note: program(noteVert, noteFrag),
    key: program(keyVert, keyFrag), frame: program(screenVert, frameFrag), spark: program(sparkVert, sparkFrag),
    flash: program(flashVert, flashFrag), down: program(screenVert, downFrag), rise: program(screenVert, riseFrag),
    final: program(screenVert, finalFrag),
  }
  const empty = gl.createVertexArray()
  const notes = ribbon([4, 4]), keys = ribbon([4, 4, 2]), sparks = ribbon([4, 4]), flashes = ribbon([4]), stretches = ribbon([4, 2])
  const grid = texture(200, 112, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
  const lights = texture(88, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
  let scene = null, mips = [], scenery = null

  // `cw`, `ch`: size in CSS points. The scenery is soft and does not need Retina resolution.
  function size(w, h, cw, ch) {
    canvas.width = w; canvas.height = h
    for (const a of scene ? [scene, scenery, ...mips] : []) { gl.deleteTexture(a.t); gl.deleteFramebuffer(a.f) }
    scene = target(w, h)
    scenery = target(cw, ch)
    mips = []
    for (let i = 1; i <= LEVELS; i++) mips.push(target(Math.max(1, w >> i), Math.max(1, h >> i)))
  }

  function use(prog, uniformLocs = {}, textures = {}) {
    gl.useProgram(prog.p)
    let unit = 0
    for (const [name, t] of Object.entries(textures)) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t)
      gl.uniform1i(prog.u[name], unit++)
    }
    for (const [name, v] of Object.entries(uniformLocs)) {
      const l = prog.u[name]
      if (l === undefined) continue
      if (typeof v === "number") gl.uniform1f(l, v)
      else if (v.length === 2) gl.uniform2fv(l, v)
      else if (v.length === 3) gl.uniform3fv(l, v)
      else gl.uniform4fv(l, v)
    }
  }
  const screen = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  const go = a => { gl.bindFramebuffer(gl.FRAMEBUFFER, a ? a.f : null); gl.viewport(0, 0, a ? a.w : canvas.width, a ? a.h : canvas.height) }

  function draw(q) {
    const { size, keyboardY, keyH, c0, width } = q
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, grid); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 200, 112, gl.RGBA, gl.UNSIGNED_BYTE, q.grid)
    gl.bindTexture(gl.TEXTURE_2D, lights); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 88, 1, gl.RGBA, gl.UNSIGNED_BYTE, q.lights)

    go(scenery)
    gl.disable(gl.BLEND)
    use(P.world, {
      size, keyboardY, c0, width, t: q.t, pps: q.pps, clock: q.clock, worldA: q.worldA, worldB: q.worldB, blend: q.blend,
      energy: q.energy, flash: q.flash, radius: q.radius, seedVal: q.seedVal, colorFlash: q.colorFlash, "waves[0]": q.waves,
    }); screen()
    go(scene)
    use(P.copy, {}, { from: scenery.t }); screen()

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    use(P.smoke, { size, keyboardY, c0, width, clock: q.clock }, { grid }); screen()

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    if (q.nNotes) {
      use(P.note, { size, keyboardY, clock: q.clock, topY: q.topY })
      notes.fill(q.notes); gl.bindVertexArray(notes.gap); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.nNotes)
    }
    if (q.nRibbon) {
      // MAX instead of sum: the stretches join without bright beads.
      gl.blendEquation(gl.MAX)
      use(P.ribbon, { size, keyboardY, c0, width, pps: q.pps, topY: q.topY, clock: q.clock })
      stretches.fill(q.ribbon); gl.bindVertexArray(stretches.gap); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.nRibbon)
      gl.blendEquation(gl.FUNC_ADD)
    }
    use(P.frame, { size, keyboardY, keyH, c0, width }, { lights }); screen()
    use(P.key, { size }, { lights })
    keys.fill(q.keys); gl.bindVertexArray(keys.gap); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.nKeys)

    gl.blendFunc(gl.ONE, gl.ONE)
    if (q.nFlashes) {
      use(P.flash, { size, keyboardY })
      flashes.fill(q.flashes); gl.bindVertexArray(flashes.gap); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.nFlashes)
    }
    use(P.spark, { size, keyboardY, c0, width })
    sparks.fill(q.sparks); gl.bindVertexArray(sparks.gap); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.sparks.length / 8)

    // Bloom: goes down blurring, comes up adding.
    gl.disable(gl.BLEND)
    let from = scene
    mips.forEach((m, i) => {
      go(m); use(P.down, { px: [1 / from.w, 1 / from.h], cut: i === 0 ? 0.55 : 0 }, { from: from.t }); screen()
      from = m
    })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = mips.length - 1; i > 0; i--) {
      go(mips[i - 1]); use(P.rise, { px: [1 / mips[i].w, 1 / mips[i].h] }, { from: mips[i].t }); screen()
    }
    gl.disable(gl.BLEND)
    go(null); use(P.final, { clock: q.clock }, { scene: scene.t, glow: mips[0].t }); screen()
  }
  return { size, draw }
}
