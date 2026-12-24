// bun tools/record.mjs <project> [--script file.mjs] [--out file.mp4]: records the demo video of a project.
// Real Chrome, headless, records its own tab (picture and sound) while <project>/demo.mjs drives the mouse.
// A demo exports `setup` (runs before recording), `clip` ([start, seconds] of the thumbnail), `sound` (keep the audio) and default async ({ page, wait, glide, tap, drag }) => {}.
import { chromium } from "playwright-core"
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { join, dirname, resolve } from "node:path"
const root = dirname(import.meta.dir), args = process.argv.slice(2), p = args[0]
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1] }
const demo = await import(resolve(opt("--script", join(root, p, "demo.mjs"))))
const output = resolve(opt("--out", join(root, "demos", `${p}.mp4`))), raw = join(root, "captures", `${p}-raw.webm`)
mkdirSync(dirname(output), { recursive: true }); mkdirSync(dirname(raw), { recursive: true })
const nav = await chromium.launch({ channel: "chrome", headless: true, ignoreDefaultArgs: ["--mute-audio"], args: ["--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--autoplay-policy=no-user-gesture-required", "--auto-accept-this-tab-capture", "--force-device-scale-factor=1.5", "--window-size=1280,863"] })
const page = await nav.newPage({ viewport: null })
// Tab capture films the real window, not an emulated viewport: size the window so the page gets 1280x720.
const cdp = await page.context().newCDPSession(page), { windowId } = await cdp.send("Browser.getWindowForTarget")
const fit = async () => {
  for (let i = 0; i < 8; i++) {
    const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]); if (w === 1280 && h === 720) return
    const { bounds } = await cdp.send("Browser.getWindowForTarget")
    await cdp.send("Browser.setWindowBounds", { windowId, bounds: { width: bounds.width + 1280 - w, height: bounds.height + 720 - h } }); await page.waitForTimeout(250)
  }
}
await fit()
page.on("pageerror", e => console.log("[pageerror]", e.message))
page.on("console", m => { if (m.type() === "error") console.log("[error]", m.text().slice(0, 300)) })
await page.goto("file://" + join(root, "bin", `${p}.html`))
const wait = ms => page.waitForTimeout(ms)

// The recording has no system pointer: this one is drawn on top of the page.
await page.evaluate(() => {
  const c = document.createElement("div")
  c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 2l14 11.500-6.200.7 3.400 7-2.700 1.300-3.300-7.100L5 19.500z" fill="#fff" stroke="#000" stroke-width="1.200" stroke-linejoin="round"/></svg>'
  c.style.cssText = "position:fixed;left:-5px;top:-2px;z-index:2147483647;pointer-events:none;transform:translate(-60px,-60px);filter:drop-shadow(0 2px 3px #0008)"
  document.documentElement.append(c)
  const ring = document.createElement("div")
  ring.style.cssText = "position:fixed;left:-17px;top:-17px;width:34px;height:34px;border:2px solid #fff;border-radius:50%;z-index:2147483646;pointer-events:none;opacity:0"
  document.documentElement.append(ring)
  let x = -60, y = -60
  const at = () => `translate(${x}px,${y}px)`
  addEventListener("pointermove", e => { x = e.clientX; y = e.clientY; c.style.transform = at() }, true)
  addEventListener("pointerdown", e => { x = e.clientX; y = e.clientY; ring.animate([{ transform: at() + " scale(.4)", opacity: .9 }, { transform: at() + " scale(1.3)", opacity: 0 }], { duration: 420, easing: "ease-out" }) }, true)
})
let at = [640, 360]
/** Moves the pointer along a soft arc, at human speed. */
const glide = async (x, y, ms = 600) => {
  const [x0, y0] = at, t0 = Date.now()
  for (let k = 0; k < 1;) {
    k = Math.min((Date.now() - t0) / ms, 1)
    const s = k * k * (3 - 2 * k), bend = Math.sin(k * Math.PI) * Math.hypot(x - x0, y - y0) * 0.06
    await page.mouse.move(x0 + (x - x0) * s, y0 + (y - y0) * s - bend); await wait(4)
  }
  at = [x, y]
}
const middle = async target => { const b = await (typeof target === "string" ? page.locator(target).first() : target).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
const tap = async (target, ms = 600) => { const [x, y] = Array.isArray(target) ? target : await middle(target); await glide(x, y, ms); await wait(90); await page.mouse.down(); await wait(70); await page.mouse.up() }
/** Holds the button and follows a path: [[x, y, ms], ...]. */
const drag = async (path, button = "left") => { await glide(path[0][0], path[0][1], path[0][2] ?? 500); await page.mouse.down({ button }); for (const [x, y, ms] of path.slice(1)) await glide(x, y, ms ?? 500); await page.mouse.up({ button }) }
const tools = { page, wait, glide, tap, drag, middle }

const parts = []
await page.exposeFunction("__part", b64 => parts.push(Buffer.from(b64, "base64")))
await page.evaluate(async () => {
  window.__tab = await navigator.mediaDevices.getDisplayMedia({ preferCurrentTab: true, selfBrowserSurface: "include", video: { frameRate: { ideal: 60, max: 60 }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true } })
})
await fit() // sharing the tab opens a bar that steals some height
await wait(1500)
await demo.setup?.(tools)
await page.evaluate(() => {
  const type = ["video/webm;codecs=vp9,opus", "video/webm;codecs=h264,opus"].find(t => MediaRecorder.isTypeSupported(t))
  const r = new MediaRecorder(window.__tab, { mimeType: type, videoBitsPerSecond: 45e6, audioBitsPerSecond: 256e3 })
  let queue = Promise.resolve()
  r.ondataavailable = e => { queue = queue.then(async () => { const u = new Uint8Array(await e.data.arrayBuffer()); let t = ""; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); await window.__part(btoa(t)) }) }
  window.__stop = () => new Promise(ok => { r.onstop = () => queue.then(ok); r.stop() })
  r.start(1000)
})
const t0 = Date.now()
await demo.default(tools)
const seconds = (Date.now() - t0) / 1000
await page.evaluate(() => window.__stop())
await nav.close()
await Bun.write(raw, Buffer.concat(parts))

// Three files: the 1080p master (not in git), a lighter 720p that GitHub plays, and a silent moving thumbnail.
const run = (...a) => { const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...a], { stdio: ["ignore", "inherit", "inherit"] }); if (r.status) process.exit(1) }
const fade = Math.max(seconds - 0.6, 0).toFixed(2), master = join(dirname(output), "1080p", `${p}.mp4`); mkdirSync(dirname(master), { recursive: true })
run("-i", raw, "-t", seconds.toFixed(2), "-vf", `fps=60,scale=1920:1080:flags=lanczos,fade=t=in:d=0.3,fade=t=out:st=${fade}:d=0.6,format=yuv420p`,
  "-af", `afade=t=in:d=0.3,afade=t=out:st=${fade}:d=0.6`, "-c:v", "libx264", "-preset", "slow", "-crf", "19", ...(demo.sound ? ["-c:a", "aac", "-b:a", "192k"] : ["-an"]), "-movflags", "+faststart", master)
const rate = Math.min(Math.floor(9.3 * 8388 / seconds) - 128, 4000), log = join(root, "captures", `${p}-pass`)
const light = ["-i", master, "-vf", "scale=1280:720:flags=lanczos", "-c:v", "libx264", "-preset", "slower", "-b:v", `${rate}k`, "-passlogfile", log]
run(...light, "-pass", "1", "-an", "-f", "null", "/dev/null")
run(...light, "-pass", "2", ...(demo.sound ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"]), "-movflags", "+faststart", output)
const [from, length] = demo.clip ?? [2, 6]
const thumb = output.replace(/mp4$/, "webp"), frames = join(root, "captures", `${p}-frames`)
rmSync(frames, { recursive: true, force: true }); mkdirSync(frames)
run("-ss", String(from), "-t", String(length), "-i", master, "-vf", "fps=20,scale=640:-1:flags=lanczos", join(frames, "%04d.png"))
if (spawnSync("img2webp", ["-loop", "0", "-lossy", "-q", "55", "-m", "6", "-d", "50", ...readdirSync(frames).sort().map(f => join(frames, f)), "-o", thumb], { stdio: ["ignore", "ignore", "inherit"] }).status) process.exit(1)
rmSync(frames, { recursive: true })
if (!args.includes("--keep")) rmSync(raw)
const mb = f => (statSync(f).size / 1048576).toFixed(1) + " MB"
console.log(`${output} · ${seconds.toFixed(1)} s · ${mb(output)} · 1080p ${mb(master)} · thumbnail ${mb(thumb)}`)
