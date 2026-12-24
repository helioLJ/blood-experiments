// bun tools/build.mjs <project>: Blood -> wasm, JS -> single bundle, everything inside bin/<project>.html
import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs"
import { join, dirname } from "node:path"
import { homedir } from "node:os"
const root = dirname(import.meta.dir), p = process.argv[2], dir = join(root, p)
mkdirSync(join(root, "bin"), { recursive: true })
const env = { ...process.env, PATH: `${homedir()}/.blood/bin:${process.env.PATH}` }
if (!env.BLOOD_WASM_LD && !Bun.which("wasm-ld")) {
  const t = join(homedir(), ".rustup/toolchains")
  for (const d of existsSync(t) ? readdirSync(t) : []) {
    const ld = join(t, d, "lib/rustlib/aarch64-apple-darwin/bin/gcc-ld/wasm-ld")
    if (existsSync(ld)) env.BLOOD_WASM_LD = ld
  }
  if (!env.BLOOD_WASM_LD) { console.error("wasm-ld is missing: brew install lld"); process.exit(1) }
}
const wasm = join(root, "bin", `${p}.wasm`)
const r = spawnSync("blood", ["build", `${p}.root`, "--emit", "cdylib", "--target", "wasm32-unknown-unknown", "-o", wasm], { cwd: dir, env, stdio: ["ignore", "inherit", "inherit"] })
if (r.status !== 0) process.exit(r.status ?? 1)
if (existsSync(join(dir, "package.json")) && !existsSync(join(dir, "node_modules")))
  spawnSync("bun", ["install"], { cwd: dir, stdio: ["ignore", "inherit", "inherit"] })
const pac = await Bun.build({
  entrypoints: [join(dir, "web/main.js")], minify: true, target: "browser",
  define: { __WASM__: JSON.stringify(readFileSync(wasm).toString("base64")) },
  loader: { ".glsl": "text", ".wgsl": "text", ".vert": "text", ".frag": "text", ".woff2": "dataurl", ".png": "dataurl" },
})
if (!pac.success) { console.error(pac.logs.join("\n")); process.exit(1) }
const js = (await pac.outputs[0].text()).replaceAll("</script", "<\\/script")
const html = readFileSync(join(dir, "web/index.html"), "utf8")
if (!html.includes("<!--SCRIPT-->")) { console.error("web/index.html needs <!--SCRIPT-->"); process.exit(1) }
const output = join(root, "bin", `${p}.html`)
writeFileSync(output, html.replace("<!--SCRIPT-->", () => `<script type="module">${js}</script>`))
console.log(`ok: ${output} (${(js.length / 1024).toFixed(0)} KB)`)
