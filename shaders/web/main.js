// The page only connects the ends: Blood (wasm) reads, validates and packs; the GPU (WebGPU) draws.
import { load } from "../../tools/blood.js"
import drop from "../wgsl/drop.wgsl"
import clouds from "../wgsl/clouds.wgsl"
import hole from "../wgsl/hole.wgsl"
import ocean from "../wgsl/ocean.wgsl"
import fractal from "../wgsl/fractal.wgsl"
import kaleidoscope from "../wgsl/kaleidoscope.wgsl"
import chrome from "../wgsl/chrome.wgsl"
import noiseCs from "./noise.wgsl"

const { b, alloc } = load()
const $ = id => document.getElementById(id)

// ---------------------------------------------------------------- bridge to Blood
const area = n => ({ p: alloc(n), n })
const eId = area(256), eSource = area(1 << 17), eSettings = area(1 << 14), output = area(1 << 20), eFrame = area(32)
const cod = new TextEncoder(), dec = new TextDecoder()
const bytes = (a, len = a.n) => new Uint8Array(b.memory.buffer, a.p, len)
const put = (a, text) => { const r = cod.encodeInto(text, bytes(a)); return r.read < text.length ? 0 : r.written }
const le = n => dec.decode(bytes(output, n))
const list = () => le(b.shaders_list(output.p, output.n)).split("\n")
const sourceOf = id => { const n = put(eId, id); return le(b.shaders_source(eId.p, n, output.p, output.n)) }
function sheet(id, source) {
  if (source.length > 60000) return { ok: false, line: 0, msg: "The code went over 64 KiB." }
  const i = put(eId, id), f = put(eSource, source)
  return JSON.parse(le(b.shaders_load(eId.p, i, eSource.p, f, output.p, output.n)))
}
function pack(id, source, settings) {
  const i = put(eId, id), f = put(eSource, source), a = put(eSettings, settings)
  const n = b.shaders_pack(eId.p, i, eSource.p, f, eSettings.p, a, output.p, output.n)
  return n ? bytes(output, n).slice() : null
}
function frame(w, h, t, dpr, m) {
  b.shaders_frame(w, h, t, dpr, m[0], m[1], 0, eFrame.p, 32)
  return bytes(eFrame)
}

// ---------------------------------------------------------------- catalog

// How many megapixels each scene can take at 60 fps on a Retina display. It starts there, with no need to stall to find out.
const MEGAPIXELS = { clouds: 2.4, hole: 3.2, drop: 3.6, fractal: 3.2, ocean: 4, kaleidoscope: 6 }
const MINE = { drop, clouds, hole, ocean, fractal, kaleidoscope }
const items = [
  ...Object.entries(MINE).map(([id, source]) => ({ id, source, mine: true })),
  // The package's liquid metal got its own version here, with studio lighting.
  ...list().map(id => ({ id, source: id === "liquid_metal" ? chrome : sourceOf(id), mine: false })),
]
for (const it of items) {
  it.original = it.source
  it.sheet = sheet(it.id, it.source)
  const c = it.sheet.controls
  ;[it.name, it.over] = [c.name, c.about]
  it.settings = new Map()
  it.scale = 0
}

// ---------------------------------------------------------------- GPU
const screen = $("screen")
let dev, format, ctx, layout, layoutPipe, meter, noiseTex, noiseSample

function withoutGpu(reason) {
  $("notice").hidden = false
  $("notice").firstElementChild.innerHTML = `<h2>This browser has not enabled the GPU (WebGPU)</h2>
    <p>${reason} Open this same file in an up-to-date Chrome or Edge with hardware acceleration on.</p>
    <p style="color:var(--erased);margin-top:8px">Behind this, a still image computed by Blood itself on the CPU.</p>`
  for (const id of ["bar", "panel", "gallery", "mark"]) $(id).hidden = true
  const source = sourceOf("mesh_gradient"), n = put(eSource, source), r = b.shaders_cpu(eSource.p, n, 320, 200, 3, output.p, output.n)
  screen.width = 320; screen.height = 200
  if (r) screen.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(bytes(output, r).slice().buffer), 320, 200), 0, 0)
}

async function startGpu() {
  if (!navigator.gpu) return "WebGPU does not exist here."
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" })
  if (!adapter) return "No GPU adapter was found."
  const time = adapter.features.has("timestamp-query")
  dev = await adapter.requestDevice({ requiredFeatures: time ? ["timestamp-query"] : [] })
  format = navigator.gpu.getPreferredCanvasFormat()
  ctx = screen.getContext("webgpu")
  ctx.configure({ device: dev, format: format })
  const visibility = GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX
  layout = dev.createBindGroupLayout({ entries: [
    { binding: 0, visibility, buffer: {} }, { binding: 1, visibility, buffer: {} },
    { binding: 2, visibility, texture: { viewDimension: "3d" } }, { binding: 3, visibility, sampler: {} },
  ] })
  generateNoise()
  layoutPipe = dev.createPipelineLayout({ bindGroupLayouts: [layout] })
  if (time) meter = {
    query: dev.createQuerySet({ type: "timestamp", count: 2 }),
    resolve: dev.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
    reading: dev.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    busy: false,
  }
  dev.lost.then(i => withoutGpu("The GPU was reset (" + i.message + "). Reload the page."))
  return null
}

/** The 3D noise texture, computed on the GPU only once, at startup. */
function generateNoise() {
  const side = 128
  const texture = dev.createTexture({ size: [side, side, side], dimension: "3d", format: "rgba8unorm", usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING })
  const pipeline = dev.createComputePipeline({ layout: "auto", compute: { module: dev.createShaderModule({ code: noiseCs }), entryPoint: "cs" } })
  const group = dev.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: texture.createView() }] })
  const enc = dev.createCommandEncoder(), pass = enc.beginComputePass()
  pass.setPipeline(pipeline)
  pass.setBindGroup(0, group)
  pass.dispatchWorkgroups(side / 4, side / 4, side / 4)
  pass.end()
  dev.queue.submit([enc.finish()])
  noiseTex = texture.createView()
  noiseSample = dev.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "repeat", addressModeV: "repeat", addressModeW: "repeat" })
}

/** Replaces the function marked with `// @texture` with a texture read, without changing the line count. */
function withTexture(wgsl) {
  const mark = /^fn (\w+)\((\w+): vec3f\) -> vec4f \{.*\} \/\/ @texture\s*$/m
  if (!mark.test(wgsl)) return wgsl
  return wgsl.replace(mark, "fn $1($2: vec3f) -> vec4f { return textureSampleLevel(noise_tex, noise_sample, $2, 0.0); }")
    + "\n@group(0) @binding(2) var noise_tex: texture_3d<f32>;\n@group(0) @binding(3) var noise_sample: sampler;\n"
}

/** Compiles the module Blood assembled. Returns { pipeline } or { line, msg }. */
async function compile(f) {
  // The error scope is a stack: opening and closing without an `await` in between does not mix compilations.
  dev.pushErrorScope("validation")
  const module = dev.createShaderModule({ code: withTexture(f.module.wgsl) })
  const errorModule = dev.popErrorScope()
  const info = await module.getCompilationInfo()
  const bad = info.messages.find(m => m.type === "error")
  await errorModule
  // The GPU's lines include the header Blood placed before your code.
  if (bad) return { line: Math.max(0, bad.lineNum - f.head), msg: bad.message }
  try {
    return { pipeline: await dev.createRenderPipelineAsync({
      layout: layoutPipe,
      vertex: { module, entryPoint: "shader_vs" },
      fragment: { module, entryPoint: "shader_fs_pm", targets: [{ format: format, blend: {
        color: { srcFactor: "constant", dstFactor: "one-minus-constant" },
        alpha: { srcFactor: "one", dstFactor: "zero" } } }] },
    }) }
  } catch (e) {
    return { line: 0, msg: e.message }
  }
}

/** A "drawable": pipeline, uniforms and the control values of a shader. */
function assemble(it, f, pipeline, source) {
  const uni = n => dev.createBuffer({ size: n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const size = Math.max(16, f.module.size)
  const d = { pipeline, frame: uni(32), params: uni(size), it, source, dirty: true }
  d.group = dev.createBindGroup({ layout: layout, entries: [{ binding: 0, resource: { buffer: d.frame } }, { binding: 1, resource: { buffer: d.params } }, { binding: 2, resource: noiseTex }, { binding: 3, resource: noiseSample }] })
  return d
}
function refreshParams(d) {
  if (!d.dirty) return
  d.dirty = false
  const lines = [...d.it.settings].map(([k, v]) => `${k}=${v}`).join("\n")
  // An old setting may no longer fit (the field changed type): then the defaults apply.
  const u = pack(d.it.id, d.source, lines) ?? pack(d.it.id, d.source, "")
  if (u) dev.queue.writeBuffer(d.params, 0, u)
}
function paint(pass, d, w, h, t, dpr, m, blend) {
  refreshParams(d)
  dev.queue.writeBuffer(d.frame, 0, frame(w, h, t, dpr, m))
  pass.setPipeline(d.pipeline)
  pass.setBindGroup(0, d.group)
  pass.setBlendConstant([blend, blend, blend, blend])
  pass.draw(3)
}
const runOn = (enc, context, extra = {}) => enc.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0.047, 0.043, 0.047, 1] }], ...extra })

// ---------------------------------------------------------------- state
let current = null, previous = null, entered = 0
let chosen = null, time = 4, speed = 1, stopped = false
const mouse = [0.5, 0.5], target = [0.5, 0.5]
const DUR = 800

async function choose(it) {
  if (chosen === it) return
  chosen = it
  for (const x of items) x.button.setAttribute("aria-selected", x === it)
  const ribbon = $("ribbon"), bt = it.button
  if (bt.offsetLeft < ribbon.scrollLeft + 20 || bt.offsetLeft + bt.offsetWidth > ribbon.scrollLeft + ribbon.clientWidth - 20)
    ribbon.scrollTo({ left: bt.offsetLeft - ribbon.clientWidth / 2 + bt.offsetWidth / 2 })
  $("name").textContent = it.name
  $("over").textContent = it.over
  $("file").textContent = it.id + ".wgsl"
  $("source").value = it.source
  $("source").scrollTop = $("source").scrollLeft = 0
  panel(it)
  enhance()
  const good = await prepare(it)
  if (chosen !== it || !good) return
  previous = current
  // The stage has its own uniforms: the thumbnail writes its own at another size.
  current = assemble(it, good.f, good.pipeline, good.source)
  gpuMs = 0
  lastDrop = performance.now()
  it.scale ||= scaleInitial(it)
  entered = performance.now()
  // If the stored edit was broken, shows the error again.
  apply()
}

// ---------------------------------------------------------------- controls
const hex = l => "#" + l.slice(0, 3).map(x => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0")).join("")
const num = x => +(+x).toFixed(4)
function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...children)
  return e
}
function change(it, key, text) {
  it.settings.set(key, text)
  markDirty(it)
}
function markDirty(it) {
  if (current?.it === it) current.dirty = true
  if (it.mini) it.mini.dirty = true
}
function sliding(min, max, step, value, onChange) {
  const r = el("input", { type: "range", min, max, step: step || (max - min) / 200, value: value })
  const paint = () => r.style.setProperty("--p", (100 * (r.value - min) / (max - min || 1)) + "%")
  r.oninput = () => { paint(); onChange(+r.value) }
  paint()
  return r
}
function control(it, p) {
  const stored = it.settings.get(p.key)
  const label = p.label
  const box = el("div", { className: "ctl" })
  if (p.hint) box.title = p.hint
  const value = el("span")
  const top = el("div", { className: "top" }, el("span", { textContent: label }), value)
  if (p.control === "color") {
    const c = el("input", { type: "color", value: stored ?? hex(p.lanes), ariaLabel: label })
    c.oninput = () => change(it, p.key, c.value)
    box.append(el("div", { className: "line" }, el("span", { textContent: label }), c))
  } else if (p.control === "toggle") {
    const on = (stored ?? String(p.lanes[0])) 
    const c = el("button", { className: "key", role: "switch", ariaLabel: label })
    c.setAttribute("aria-checked", on === "true" || on === "1")
    c.onclick = () => { const v = c.getAttribute("aria-checked") !== "true"; c.setAttribute("aria-checked", v); change(it, p.key, String(v)) }
    box.append(el("div", { className: "line" }, el("span", { textContent: label }), c))
  } else if (p.control === "choice") {
    const sel = stored ?? p.options[p.lanes[0]]
    const group = el("div", { className: "options", role: "radiogroup" })
    for (const o of p.options) {
      const bt = el("button", { textContent: o, role: "radio" })
      bt.setAttribute("aria-checked", o === sel)
      bt.onclick = () => { for (const x of group.children) x.setAttribute("aria-checked", x === bt); change(it, p.key, o) }
      group.append(bt)
    }
    box.append(top, group)
  } else if (p.control === "point") {
    const min = p.min ?? 0, max = p.max ?? 1
    let [x, y] = stored ? stored.split(",").map(Number) : p.lanes
    const pad = el("div", { className: "xy" }), point = el("i")
    const draw = () => { point.style.left = 100 * (x - min) / (max - min) + "%"; point.style.top = 100 * (y - min) / (max - min) + "%"; value.textContent = `${x.toFixed(2)}, ${y.toFixed(2)}` }
    const play = e => {
      if (e.type === "pointerdown") pad.setPointerCapture(e.pointerId)
      else if (!pad.hasPointerCapture(e.pointerId)) return
      const r = pad.getBoundingClientRect(), clampTo = v => Math.min(1, Math.max(0, v))
      x = num(min + clampTo((e.clientX - r.left) / r.width) * (max - min))
      y = num(min + clampTo((e.clientY - r.top) / r.height) * (max - min))
      draw(); change(it, p.key, `${x}, ${y}`)
    }
    pad.onpointerdown = pad.onpointermove = play
    pad.append(point); draw()
    box.append(top, pad)
  } else {
    const vector = p.control === "vec"
    const vals = stored ? stored.split(",").map(Number) : [...p.lanes]
    const min = p.min ?? 0, max = p.max ?? (p.control === "angle" ? 6.2832 : p.control === "seed" ? 100 : 1)
    const step = p.control === "int" || p.control === "seed" ? 1 : p.step
    box.append(top)
    vals.slice(0, vector ? vals.length : 1).forEach((v, i) => box.append(sliding(min, max, step, v, n => {
      vals[i] = n; value.textContent = vals.map(num).join(", ")
      change(it, p.key, vals.join(", "))
    })))
    value.textContent = vals.slice(0, vector ? vals.length : 1).map(num).join(", ")
  }
  return box
}
function panel(it) {
  const box = $("panel")
  box.textContent = ""
  let folder = null
  for (const p of it.sheet.controls.params) {
    if (p.control === "hidden" || p.control === "monitor") continue
    if (p.folder !== folder) { folder = p.folder; if (folder) box.append(el("h2", { textContent: folder })) }
    box.append(control(it, p))
  }
  box.hidden = !box.children.length
  const reset = el("button", { id: "pattern", textContent: "Back to default" })
  reset.onclick = () => { it.settings.clear(); markDirty(it); panel(it) }
  box.append(reset)
}

// ---------------------------------------------------------------- editor
const KEYS = new Set("fn let var const struct for while loop if else break continue return true false".split(" "))
const KINDS = /^(f32|i32|u32|bool|vec[234][whoosh]?|mat[234]x[234]f?|array)$/
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
function enhanceLine(l) {
  return l.replace(/(\/\/.*$)|(@\w+)|(\b0x[0-9a-fA-F]+u?\b|\b\d+\.?\d*(?:e-?\d+)?[uif]?\b)|(\b[A-Za-z_]\w*\b)(\s*\()?|[&<]/g, (m, c, a, n, id, pair) => {
    if (c) return `<span class="${/@/.test(c) ? "a" : "c"}">${esc(c)}</span>`
    if (a) return `<span class="a">${a}</span>`
    if (n) return `<span class="n">${n}</span>`
    if (id) {
      const k = KEYS.has(id) ? "k" : KINDS.test(id) ? "t" : pair ? "f" : null
      return (k ? `<span class="${k}">${id}</span>` : id) + (pair ?? "")
    }
    return esc(m)
  })
}
let lineBad = 0
function enhance() {
  $("enhancement").innerHTML = $("source").value.split("\n").map((l, i) => `<div class="l${i + 1 === lineBad ? " bad" : ""}" data-n="${i + 1}">${enhanceLine(l)}</div>`).join("")
  roll()
}
function roll() {
  const f = $("source"), r = $("enhancement")
  r.scrollTop = f.scrollTop
  r.scrollLeft = f.scrollLeft
}
/** Scrolls the editor to the marked line, if it is out of view. */
function showLine() {
  if (!lineBad) return
  const area = $("source"), y = 8 + (lineBad - 1) * 18
  if (y < area.scrollTop + 18 || y > area.scrollTop + area.clientHeight - 54) area.scrollTop = y - area.clientHeight / 2
  roll()
}
$("state").onclick = showLine
function say(text, bad = false) {
  $("state").textContent = text
  $("state").classList.toggle("bad", bad)
}
let request = 0, wait = 0
/** Recompiles the editor's text. If it fails, the last good image stays on screen. */
async function apply() {
  const it = chosen, source = $("source").value, mine = ++request
  it.source = source
  const failure = ({ line, msg }) => {
    lineBad = line
    say(line ? `Line ${line}: ${msg}` : msg, true)
    enhance()
    showLine()
  }
  const f = sheet(it.id, source)
  if (!f.ok) return failure(f)
  const good = () => {
    lineBad = 0
    enhance()
    say(f.gpuOnly ? "Compiled. Uses features only the GPU understands." : "Compiled by Blood and running on the GPU.")
  }
  if (current?.it === it && current.source === source) return good()
  const r = await compile(f)
  if (mine !== request || chosen !== it) return
  if (!r.pipeline) return failure({ line: r.line, msg: r.msg })
  it.sheet = f
  it.ready = Promise.resolve({ pipeline: r.pipeline, f, source })
  it.mini = assemble(it, f, r.pipeline, source)
  current = assemble(it, f, r.pipeline, source)
  panel(it)
  good()
}
$("source").oninput = () => {
  lineBad = 0
  enhance()
  clearTimeout(wait)
  wait = setTimeout(apply, 350)
}
$("source").onscroll = roll
$("source").onkeydown = e => {
  if (e.key === "Tab") { e.preventDefault(); document.execCommand("insertText", false, "  ") }
  if (e.key === "Escape") openEditor(false)
}
$("restore").onclick = () => { $("source").value = chosen.original; chosen.settings.clear(); markDirty(chosen); enhance(); apply(); panel(chosen) }
function openEditor(yes) {
  $("editor").hidden = !yes
  document.body.classList.toggle("editing", yes)
  $("codeBtn").setAttribute("aria-pressed", yes)
  if (yes) { enhance(); $("source").focus({ preventScroll: true }) }
}
$("codeBtn").onclick = () => openEditor($("editor").hidden)
$("close").onclick = () => openEditor(false)

// ---------------------------------------------------------------- bar and keyboard
function pause() {
  stopped = !stopped
  $("pause").textContent = stopped ? "Resume" : "Pause"
  $("pause").setAttribute("aria-pressed", stopped)
}
$("pause").onclick = pause
const vel = $("vel")
const putVel = () => { speed = +vel.value; $("velOut").textContent = speed.toFixed(1) + "x"; vel.style.setProperty("--p", speed / 3 * 100 + "%") }
vel.oninput = putVel
putVel()
const screenFull = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
$("full").onclick = screenFull
let vanish = 0
function hide(yes = !document.body.classList.contains("clean")) {
  document.body.classList.toggle("clean", yes)
  if (yes) showBack()
}
function showBack() {
  $("back").classList.add("ve")
  clearTimeout(vanish)
  vanish = setTimeout(() => $("back").classList.remove("ve"), 1800)
}
$("hide").onclick = () => hide(true)
$("back").onclick = () => hide(false)
addEventListener("keydown", e => {
  if (e.target.matches("textarea, input") || e.metaKey || e.ctrlKey) return
  if (e.code === "Space") { e.preventDefault(); pause() }
  else if (e.key === "h" || e.key === "H") hide()
  else if (e.key === "Escape") hide(false)
  else if (e.key === "f" || e.key === "F") screenFull()
  else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault()
    choose(items[(items.indexOf(chosen) + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length])
  }
})
const pointAt = e => { target[0] = e.clientX / innerWidth; target[1] = e.clientY / innerHeight }
screen.onpointermove = pointAt
screen.onpointerdown = e => { screen.setPointerCapture(e.pointerId); pointAt(e) }
addEventListener("pointermove", () => { if (document.body.classList.contains("clean")) showBack() })
$("ribbon").addEventListener("wheel", e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { $("ribbon").scrollLeft += e.deltaY; e.preventDefault() } }, { passive: false })

$("png").onclick = async () => {
  if (!current) return
  const w = 3840, h = 2160, c = el("canvas", { width: w, height: h })
  const cx = c.getContext("webgpu")
  cx.configure({ device: dev, format: format })
  $("png").textContent = "Rendering..."
  const enc = dev.createCommandEncoder(), pass = runOn(enc, cx)
  paint(pass, current, w, h, time, w / innerWidth, mouse, 1)
  pass.end()
  dev.queue.submit([enc.finish()])
  c.toBlob(blob => {
    const a = el("a", { href: URL.createObjectURL(blob), download: `shader-${current.it.id}-4k.png` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    $("png").textContent = "Save 4K PNG"
  }, "image/png")
}

// ---------------------------------------------------------------- gallery
// Compiling everything at once stalls the first load: each shader joins a queue, one at a time.
async function compileItem(it) {
  const r = await compile(it.sheet)
  if (!r.pipeline) { console.error(it.id, r.line, r.msg); return null }
  it.ctx = it.screen.getContext("webgpu")
  it.ctx.configure({ device: dev, format: format })
  it.mini = assemble(it, it.sheet, r.pipeline, it.original)
  return { pipeline: r.pipeline, f: it.sheet, source: it.original }
}
const prepare = it => it.ready ??= compileItem(it)
const slack = ms => new Promise(ok => setTimeout(ok, ms))
function gallery() {
  items.forEach((it, i) => {
    if (i && !it.mine && items[i - 1].mine) $("ribbon").append(el("div", { className: "border", title: "From here on: the library in Blood's shader package" }))
    it.screen = el("canvas", { width: 264, height: 156 })
    it.button = el("button", { className: "mini", role: "option", title: it.over },
      el("span", { className: "frame" }, it.screen), el("span", { className: "name", textContent: it.name }))
    it.button.onclick = () => choose(it)
    $("ribbon").append(it.button)
  })
}
/** Thumbnails arrive little by little, after the stage is already drawing. */
async function fillInThumbnails() {
  await slack(150)
  for (const it of items) { await prepare(it); await slack(40) }
}

// ---------------------------------------------------------------- frame by frame
let before = 0, average = 16.7, count = 0, gpuMs = 0, lastDrop = 0, turnNo = 0

function scaleInitial(it) {
  const dpr = Math.min(2, devicePixelRatio || 1), pixels = innerWidth * innerHeight * dpr * dpr
  return Math.min(1, Math.sqrt((MEGAPIXELS[it.id] ?? 9) * 1e6 / pixels))
}
function adjustScale(now) {
  // With a GPU timer we can aim directly; without it, only the interval between frames.
  const it = current.it
  let fresh = it.scale
  if (gpuMs > 12.5 || average > 19.5) fresh *= Math.max(0.75, Math.sqrt(11 / Math.max(gpuMs, average - 6)))
  // Returns to the starting point as soon as there is slack; goes past it only with plenty.
  else if (average < 17.6 && now - lastDrop > 3000 && (!meter || gpuMs < (it.scale < scaleInitial(it) ? 10 : 7))) fresh *= 1.06
  if (fresh < it.scale) lastDrop = now
  // Climbs at most a bit above the starting point: climbing too far just to drop again stutters.
  it.scale = Math.min(1, scaleInitial(it) * 1.15, Math.max(0.3, fresh))
}

function draw(now) {
  requestAnimationFrame(draw)
  const dt = Math.min(0.05, (now - before) / 1000 || 0)
  // An isolated hitch (exporting, switching windows) is no reason to lower the resolution.
  if (before && now - before < 80) average = average * 0.92 + (now - before) * 0.08
  before = now
  if (!stopped) time += dt * speed
  const k = 1 - Math.exp(-dt * 7)
  mouse[0] += (target[0] - mouse[0]) * k
  mouse[1] += (target[1] - mouse[1]) * k
  if (!current) return

  const passage = Math.min(1, (now - entered) / DUR)
  if (passage >= 1) previous = null
  if (++count % 20 === 0 && !previous && now - entered > 1200) adjustScale(now)

  const dpr = Math.min(2, devicePixelRatio || 1), scale = dpr * current.it.scale
  const w = Math.max(1, Math.round(innerWidth * scale)), h = Math.max(1, Math.round(innerHeight * scale))
  if (screen.width !== w || screen.height !== h) { screen.width = w; screen.height = h }

  const enc = dev.createCommandEncoder()
  const measure = meter && !meter.busy && !previous
  const pass = runOn(enc, ctx, measure ? { timestampWrites: { querySet: meter.query, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : {})
  if (previous) paint(pass, previous, w, h, time, scale, mouse, 1)
  const soft = passage * passage * (3 - 2 * passage)
  paint(pass, current, w, h, time, scale, mouse, previous ? soft : 1)
  pass.end()
  if (measure) {
    enc.resolveQuerySet(meter.query, 0, 2, meter.resolve, 0)
    enc.copyBufferToBuffer(meter.resolve, 0, meter.reading, 0, 16)
  }

  // Live thumbnails: half on each frame, only the visible ones.
  turnNo ^= 1
  const ribbon = $("ribbon"), left = ribbon.scrollLeft - 140, dir = ribbon.scrollLeft + ribbon.clientWidth
  if (!document.body.classList.contains("clean")) items.forEach((it, i) => {
    if (i % 2 !== turnNo || !it.mini || it.button.offsetLeft < left || it.button.offsetLeft > dir) return
    const p = runOn(enc, it.ctx)
    paint(p, it.mini, 264, 156, time + 2, 2, [0.5, 0.5], 1)
    p.end()
  })
  dev.queue.submit([enc.finish()])
  window.__first ??= performance.now()

  if (measure) {
    meter.busy = true
    meter.reading.mapAsync(GPUMapMode.READ).then(() => {
      const t = new BigUint64Array(meter.reading.getMappedRange())
      const ms = Number(t[1] - t[0]) / 1e6
      meter.reading.unmap()
      meter.busy = false
      if (ms > 0 && ms < 1000) gpuMs = gpuMs ? gpuMs * 0.85 + ms * 0.15 : ms
    })
  }
  if (count % 30 === 0) $("measured").textContent = `${w}×${h} on the GPU · ${Math.round(1000 / average)} frames per second`
}

const problem = await startGpu().catch(e => e.message)
if (problem) withoutGpu(problem)
else {
  gallery()
  const initial = location.hash.slice(1)
  choose(items.find(i => i.id === initial) ?? items[0])
  requestAnimationFrame(draw)
  fillInThumbnails()
}
