// Everything GPU: Blood delivers numbers, WebGL2 turns them into light.
// Steps arrive at 60 Hz; the screen may run at 120. Between one step and the next, we blend the two.
import common from "./common.glsl"
import quad from "./quad.vert"
import scene from "./scene.glsl"
import blend from "./blend.glsl"
import glow from "./glow.glsl"
import final from "./final.glsl"
import pointsV from "./points.vert"
import pointsF from "./points.glsl"
import blood from "./blood.glsl"

export function createDrawing(screen) {
  const gl = screen.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" })
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) throw Error("This browser does not support WebGL2 with floating-point textures.")
  const shadow = (kind, src) => {
    const s = gl.createShader(kind)
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    return s
  }
  const program = (v, f) => {
    const p = gl.createProgram()
    gl.attachShader(p, shadow(gl.VERTEX_SHADER, v)); gl.attachShader(p, shadow(gl.FRAGMENT_SHADER, f))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    const u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "")
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }
  const full = f => program(quad, common + f)
  const P = {
    scene: full(scene), blend: full(blend), glow: full(glow), final: full(final), blood: full(blood),
    points: program(pointsV, pointsF),
  }

  const texture = (w, h, inner, format, kind = gl.FLOAT) => {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, kind, null)
    for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val)
    return { t, w, h }
  }
  const target = (w, h) => {
    const t = texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)
    t.f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.t, 0)
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    return t
  }
  const loose = a => { if (!a) return; gl.deleteTexture(a.t); if (a.f) gl.deleteFramebuffer(a.f) }

  let pair = {}, wallAt, main, liquid, levels = [], W = 0, H = 0
  let nPoints = 0
  const empty = gl.createVertexArray()
  // Each instance list: a vector of attributes over a buffer.
  const instances = (attributes, step, divisor) => {
    const gap = gl.createVertexArray(), buf = gl.createBuffer()
    gl.bindVertexArray(gap); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    attributes.forEach(([n, shift], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, step, shift); gl.vertexAttribDivisor(i, divisor) })
    gl.bindVertexArray(null)
    return { gap, buf }
  }
  const iPoints = instances([[4, 0], [1, 16]], 20, 1)
  // The 3D liquid: capsules in a texture and a bit mask per tile.
  const BUBBLES = 48, TOTAL = 80, LX = 36, LY = 22
  const exact = (w, h, inner, format, kind) => {
    const t = texture(w, h, inner, format, kind)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    return t
  }
  const prim = exact(TOTAL, 2, gl.RGBA32F, gl.RGBA, gl.FLOAT)
  const mask = exact(LX, LY, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT)
  const dataPrim = new Float32Array(TOTAL * 8), bits = new Uint32Array(LX * LY * 4)
  const sphBefore = new Float32Array(640), sphNow = new Float32Array(640)
  let hasSpheres = false

  // Physics grid -> screen units (height = 1), blending the previous step with the current one.
  function capsules(alpha, vis) {
    const asp = screen.width / screen.height
    bits.fill(0)
    const list = []
    for (let s = 0; s < TOTAL; s++) {
      const k = s * 8
      if (!sphNow[k + 4]) continue
      const from = s < BUBBLES && sphBefore[k + 4] ? sphBefore : sphNow
      const v = j => from[k + j] + (sphNow[k + j] - from[k + j]) * alpha
      list.push({
        ax: ((v(0) - 0.5) / vis[0] - 0.5) * asp, ay: 0.5 - (v(1) - 0.5) / vis[1],
        bx: ((v(2) - 0.5) / vis[0] - 0.5) * asp, by: 0.5 - (v(3) - 0.5) / vis[1],
        r: v(4) / vis[1], z: v(7) / vis[1],
      })
    }
    // The largest first; whatever is entirely inside another ball does not change the surface.
    list.sort((p, q) => q.r - p.r)
    const stay = []
    for (const c of list) {
      const inside = stay.some(g => Math.hypot(c.ax - g.ax, c.ay - g.ay) + c.r < g.r - 0.006 && Math.hypot(c.bx - g.ax, c.by - g.ay) + c.r < g.r - 0.006)
      if (!inside) stay.push(c)
    }
    let n = 0
    for (const { ax, ay, bx, by, r, z } of stay) {
      dataPrim.set([ax, ay, z, r], n * 4)
      dataPrim.set([bx, by, z, 0], (TOTAL + n) * 4)
      const slack = r + Math.min(0.11, r * 1.3) + 0.03
      const column = x => Math.max(0, Math.min(LX - 1, Math.floor((x / asp + 0.5) * LX)))
      const line = y => Math.max(0, Math.min(LY - 1, Math.floor((0.5 - y) * LY)))
      for (let j = line(Math.max(ay, by) + slack); j <= line(Math.min(ay, by) - slack); j++)
        for (let i = column(Math.min(ax, bx) - slack); i <= column(Math.max(ax, bx) + slack); i++)
          bits[(j * LX + i) * 4 + (n >> 5)] |= 1 << (n & 31)
      n++
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, prim.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TOTAL, 2, gl.RGBA, gl.FLOAT, dataPrim)
    gl.bindTexture(gl.TEXTURE_2D, mask.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LX, LY, gl.RGBA_INTEGER, gl.UNSIGNED_INT, bits)
  }
  const loadBuf = (inst, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, inst.buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW) }

  function grid(w, h) {
    if (w === W && h === H) return
    for (const x of Object.values(pair)) { loose(x.before); loose(x.now); loose(x.middle) }
    loose(wallAt)
    W = w; H = h
    pair = {}
    for (const name of ["ink", "matter"]) pair[name] = { before: texture(w, h, gl.RGBA16F, gl.RGBA), now: texture(w, h, gl.RGBA16F, gl.RGBA), middle: target(w, h) }
    wallAt = texture(w, h, gl.R16F, gl.RED)
  }
  function size(width, alt) {
    screen.width = width; screen.height = alt
    loose(main); levels.forEach(loose); loose(liquid)
    main = target(width, alt)
    // A ray per pixel is expensive: the liquid is rendered at 65% and upscaled.
    liquid = target(Math.round(width * 0.65), Math.round(alt * 0.65))
    levels = []
    for (let i = 1; i <= 6 && (alt >> i) > 8; i++) levels.push(target(width >> i, alt >> i))
  }
  const riseTexture = (t, format, data) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.w, t.h, format, gl.FLOAT, data) }

  // Receives a new physics step.
  function receive(m) {
    grid(m.W, m.H)
    for (const name of ["ink", "matter"]) {
      if (!m[name]) continue
      const x = pair[name];
      [x.before, x.now] = [x.now, x.before]
      riseTexture(x.now, gl.RGBA, m[name])
      if (x.fresh === undefined) { riseTexture(x.before, gl.RGBA, m[name]) }
      x.fresh = true
    }
    if (m.wallAt) riseTexture(wallAt, gl.RED, m.wallAt)
    if (m.spheres) {
      sphBefore.set(hasSpheres ? sphNow : m.spheres)
      sphNow.set(m.spheres)
      hasSpheres = true
    } else hasSpheres = false
    if (m.points) { loadBuf(iPoints, m.points); nPoints = m.points.length / 5 }
  }

  const connect = (prog, textures = {}, turnInto = 1) => {
    gl.useProgram(prog.p)
    let i = 0
    for (const [name, t] of Object.entries(textures)) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(prog.u[name], i++) }
    if (prog.u.uTurnInto !== undefined) gl.uniform1f(prog.u.uTurnInto, turnInto)
  }
  const into = a => { gl.bindFramebuffer(gl.FRAMEBUFFER, a?.f ?? null); gl.viewport(0, 0, a?.w ?? screen.width, a?.h ?? screen.height) }
  const fillUp = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  const blurs = (from, to, step = 1, threshold = 0) => {
    into(to); connect(P.glow, { uSource: from }, 0)
    gl.uniform2f(P.glow.u.uStep, step / from.w, step / from.h); gl.uniform1f(P.glow.u.uThreshold, threshold)
    fillUp()
    return to
  }

  // Each program draws once into a tiny target: the driver compiles now, at startup,
  // and the first scene switch does not stutter.
  function warm() {
    const t = target(4, 4), emptyTex = texture(1, 1, gl.RGBA16F, gl.RGBA)
    // Unbinds everything that was bound; then each sampler points to a texture of its type.
    for (let u = 0; u < 8; u++) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, u === 1 ? mask.t : emptyTex.t) }
    into(t)
    const use = prog => {
      gl.useProgram(prog.p)
      for (const [name, place] of Object.entries(prog.u)) if (/^u(Ink|Matter|WallAt|Before|Now|Source|Scene|Glow|Prim|Mask)$/.test(name)) gl.uniform1i(place, name === "uMask" ? 1 : 0)
    }
    gl.bindVertexArray(empty)
    for (const [name, prog] of Object.entries(P)) if (name !== "points") { use(prog); fillUp() }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    use(P.glow); gl.bindVertexArray(empty); fillUp()
    use(P.points); gl.bindVertexArray(iPoints.gap)
    gl.drawArraysInstanced(gl.LINES, 0, 2, 1); gl.drawArraysInstanced(gl.POINTS, 0, 1, 1)
    gl.disable(gl.BLEND)
    loose(t); loose(emptyTex)
  }

  return {
    size, receive, warm,
    frame({ mode, time, alpha, cut, waves }) {
      if (!W) return
      gl.disable(gl.BLEND)
      const ehBlood = mode === 6, bright = mode === 2
      const vis = [W - 2 - cut, H - 2]
      if (ehBlood) {
        capsules(alpha, vis)
        into(liquid)
        connect(P.blood, { uMask: mask, uPrim: prim, uWallAt: wallAt })
        gl.uniform2f(P.blood.u.uGrid, W, H); gl.uniform2f(P.blood.u.uScreen, liquid.w, liquid.h); gl.uniform1f(P.blood.u.uTime, time)
        gl.bindVertexArray(empty)
        fillUp()
      } else {
        for (const x of Object.values(pair)) {
          into(x.middle); connect(P.blend, { uBefore: x.before, uNow: x.now }, 0)
          gl.uniform1f(P.blend.u.uAlpha, alpha)
          fillUp()
        }
        into(main)
        connect(P.scene, { uInk: pair.ink.middle, uMatter: pair.matter.middle, uWallAt: wallAt })
        gl.uniform2f(P.scene.u.uGrid, W, H); gl.uniform2f(P.scene.u.uScreen, screen.width, screen.height)
        gl.uniform2f(P.scene.u.uVis, ...vis)
        gl.uniform1f(P.scene.u.uTime, time); gl.uniform1i(P.scene.u.uMode, mode)
        fillUp()
        if (mode !== 4 && nPoints) {
          gl.enable(gl.BLEND)
          if (bright) gl.blendFunc(gl.ZERO, gl.ONE); else gl.blendFunc(gl.ONE, gl.ONE)
          connect(P.points, { uInk: pair.ink.middle })
          gl.uniform2f(P.points.u.uGrid, W, H); gl.uniform2f(P.points.u.uVis, ...vis)
          gl.uniform1i(P.points.u.uMode, mode); gl.uniform1f(P.points.u.uAlpha, alpha); gl.uniform1f(P.points.u.uTime, time)
          gl.bindVertexArray(iPoints.gap)
          const px = screen.height / 900
          // Streaks only where the streak is the point: the wake's wind and the embers.
          if (mode === 3 || mode === 1) { gl.uniform1f(P.points.u.uTail, 1); gl.uniform1f(P.points.u.uPx, px); gl.drawArraysInstanced(gl.LINES, 0, 2, nPoints) }
          if (mode !== 3) { gl.uniform1f(P.points.u.uTail, 0); gl.uniform1f(P.points.u.uPx, px); gl.drawArraysInstanced(gl.POINTS, 0, 1, nPoints) }
          gl.disable(gl.BLEND)
        }
      }
      // Pyramid bloom.
      let from = ehBlood ? liquid : main
      levels.forEach((n, i) => { from = blurs(from, n, 1, i === 0 ? (ehBlood ? 0.7 : 0.32) : 0) })
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      for (let i = levels.length - 2; i >= 0; i--) blurs(levels[i + 1], levels[i], 0.75)
      gl.disable(gl.BLEND)
      into(null)
      connect(P.final, { uScene: ehBlood ? liquid : main, uGlow: levels[0] }, 0)
      gl.uniform1f(P.final.u.uForce, ehBlood ? 0.1 : mode === 5 || mode === 4 ? 0.26 : 0.2)
      gl.uniform1f(P.final.u.uBright, bright ? 1 : ehBlood ? -1 : 0)
      gl.uniform2f(P.final.u.uScreen, screen.width, screen.height)
      gl.uniform4fv(P.final.u.uWaves, waves)
      fillUp()
    },
  }
}
