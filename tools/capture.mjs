// bun tools/capture.mjs <project> [script.mjs] [--w 1440 --h 900 --dpr 2]: opens real Chrome, headless, with the GPU.
// Without a script: shots at 1 s, 4 s and 10 s. A script exports default async ({ page, shot, wait }) => {}.
// Frames spent taking shots are not counted. Output goes to captures/<project>/. Always reports fps, frame times and console errors.
import { chromium } from "playwright-core"
import { mkdirSync } from "node:fs"
import { join, dirname, resolve } from "node:path"
const root = dirname(import.meta.dir), args = process.argv.slice(2), p = args[0]
const num = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : Number(args[i + 1]) }
const script = args[1] && !args[1].startsWith("--") ? args[1] : null
const dir = join(root, "captures", p); mkdirSync(dir, { recursive: true })
const nav = await chromium.launch({ channel: "chrome", headless: true, args: ["--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] })
const page = await nav.newPage({ viewport: { width: num("--w", 1440), height: num("--h", 900) }, deviceScaleFactor: num("--dpr", 1) })
let errors = 0
page.on("console", m => { if (["error", "warning"].includes(m.type())) { errors++; if (errors < 20) console.log(`[${m.type()}]`, m.text().slice(0, 600)) } })
page.on("pageerror", e => { errors++; console.log("[pageerror]", e.stack?.slice(0, 900)) })
await page.addInitScript(() => {
  const t = window.__q = []; let u = 0
  const f = a => { if (window.__shot) u = 0; else { if (u) t.push(a - u); u = a } if (t.length > 600) t.shift(); requestAnimationFrame(f) }
  requestAnimationFrame(f)
})
const wait = ms => page.waitForTimeout(ms)
const shot = async name => { const c = join(dir, `${name}.png`); await page.evaluate(() => { window.__shot = true }); await page.screenshot({ path: c }); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => { window.__shot = false; r() })))); console.log("shot", c) }
await page.goto("file://" + join(root, "bin", `${p}.html`))
try {
  if (script) await (await import(resolve(script))).default({ page, shot, wait })
  else { await wait(1000); await shot("t01"); await wait(3000); await shot("t04"); await wait(6000); await shot("t10") }
} catch (e) { errors++; console.log("[script]", e.message) }
const q = (await page.evaluate(() => window.__q)).toSorted((a, b) => a - b)
if (q.length) console.log(`frames ${q.length} · median ${q[q.length >> 1].toFixed(1)} ms · p95 ${q[Math.floor(q.length * .95)].toFixed(1)} ms · worst ${q.at(-1).toFixed(0)} ms · errors ${errors}`)
await nav.close()
