// Minimal bridge between the page and Blood's .wasm. The bundler defines __WASM__ (base64).
/* global __WASM__ */
export function load(imports = {}) {
  const bytes = Uint8Array.from(atob(__WASM__), c => c.charCodeAt(0))
  const b = new WebAssembly.Instance(new WebAssembly.Module(bytes), imports).exports
  b.__wasm_call_ctors?.()
  const alloc = n => { const p = b.blood_alloc(n, 16) >>> 0; if (!p) throw Error("out of memory"); return p }
  // memory.grow swaps the buffer: create the view when you need it, never keep it across calls that allocate.
  const f32 = (p, n) => new Float32Array(b.memory.buffer, p, n)
  const u8 = (p, n) => new Uint8Array(b.memory.buffer, p, n)
  return { b, alloc, f32, u8, bytes, size: bytes.length }
}
