// Computes the clouds' 3D texture once: noise that repeats without a seam.
@group(0) @binding(0) var result: texture_storage_3d<rgba8unorm, write>;

fn h(c: vec3u, seed: u32) -> vec3f {
  var v = c * 1664525u + vec3u(1013904223u + seed);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn back(c: vec3i, n: i32) -> vec3u { return vec3u((c + vec3i(n)) % vec3i(n)); }

fn value(p: vec3f, n: i32) -> f32 {
  let x = p * f32(n);
  let i = vec3i(floor(x));
  var f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  var s: array<f32, 8>;
  for (var k = 0; k < 8; k++) { s[k] = h(back(i + vec3i(k & 1, (k >> 1) & 1, k >> 2), n), 7u).x; }
  return mix(mix(mix(s[0], s[1], f.x), mix(s[2], s[3], f.x), f.y), mix(mix(s[4], s[5], f.x), mix(s[6], s[7], f.x), f.y), f.z);
}

// 1 at the center of each cell, falling to the border: gives the round lumps.
fn segments(p: vec3f, n: i32) -> f32 {
  let x = p * f32(n);
  let i = vec3i(floor(x));
  let f = fract(x);
  var near = 1.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var w = -1; w <= 1; w++) {
    let c = vec3i(w, y, z);
    let d = vec3f(c) + h(back(i + c, n), u32(n)) - f;
    near = min(near, dot(d, d));
  } } }
  return 1.0 - sqrt(near);
}

@compute @workgroup_size(4, 4, 4)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / 128.0;
  let slick = value(p, 4) * 0.62 + value(p, 8) * 0.26 + value(p, 16) * 0.12;
  let big = segments(p, 4) * 0.72 + segments(p, 9) * 0.28;
  let medium = segments(p, 8) * 0.68 + segments(p, 17) * 0.32;
  let tiny = segments(p, 16) * 0.65 + segments(p, 32) * 0.35;
  textureStore(result, id, vec4f(slick, big, medium, tiny));
}
