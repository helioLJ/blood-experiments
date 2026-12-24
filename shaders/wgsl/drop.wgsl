// @shader name("Living blood") tags(animated)
// @about("A crimson liquid under studio lights. Move the mouse to pull out a drop.")
struct Params {
  // @folder("Liquid")
  // @color default(#d9122f) label("Color")
  color: vec3f,
  // @range(0.1, 0.9) step(0.01) default(0.55) label("Viscosity")
  glue: f32,
  // @range(0, 1) step(0.01) default(0.55) label("Ripple")
  waves: f32,
  // @folder("Light")
  // @range(0.3, 2) step(0.01) default(1.0) label("Glow")
  glow: f32,
  // @bool default(false) label("Halftone")
  halftone: u32,
}

fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// Where the mouse points, on the liquid's plane.
fn goal() -> vec3f {
  let a = frame.resolution.x / frame.resolution.y;
  return vec3f((frame.pointer.x - 0.5) * a * 3.3, (0.5 - frame.pointer.y) * 3.3, 0.2);
}

fn drop(p: vec3f, t: f32, f: f32, radius: f32, amp: vec3f) -> f32 {
  let c = vec3f(sin(t * 0.61 * f + f * 4.0), sin(t * 0.47 * f + f * 2.0), sin(t * 0.53 * f + f)) * amp;
  return length(p - c) - radius;
}

fn map(p: vec3f) -> f32 {
  let t = frame.time;
  let k = params.glue;
  var d = length(p * vec3f(1.0, 1.08, 1.0)) - 0.78;
  // Two families of waves: a wide one that changes the silhouette, and a short one on the skin.
  d += params.waves * 0.16 * sin(2.6 * p.x + 1.1 * t) * sin(2.9 * p.y - 0.9 * t) * sin(2.3 * p.z + 0.7 * t + 1.0);
  d += params.waves * 0.035 * sin(7.0 * p.x - 2.1 * t + 3.0 * p.y) * sin(6.0 * p.y + 1.7 * t) * sin(8.0 * p.z + t);
  d = smin(d, drop(p, t, 1.0, 0.46, vec3f(1.35, 0.7, 0.4)), k);
  d = smin(d, drop(p, t, 1.37, 0.36, vec3f(1.55, 0.85, 0.5)), k);
  d = smin(d, drop(p, t, 1.71, 0.26, vec3f(1.25, 1.1, 0.6)), k);
  d = smin(d, drop(p, t, 0.83, 0.17, vec3f(2.3, 0.95, 0.6)), k);
  d = smin(d, drop(p, t, 2.11, 0.09, vec3f(2.2, 1.25, 0.9)), k);
  d = smin(d, length(p - goal()) - 0.34, k * 1.25);
  return d;
}

fn normal(p: vec3f) -> vec3f {
  let e = vec2f(0.0025, -0.0025);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

// A soft rectangular light box, seen from a reflection.
fn softbox(r: vec3f, dir: vec3f, width: f32, alt: f32) -> f32 {
  let z = dot(r, dir);
  if (z <= 0.0) { return 0.0; }
  let side = normalize(cross(vec3f(0.0, 1.0, 0.001), dir));
  let up = cross(dir, side);
  let q = vec2f(dot(r, side), dot(r, up)) / z;
  let d = sd_round_box(q, vec2f(width, alt), min(width, alt));
  return smoothstep(0.09, -0.02, d);
}

fn studio(r: vec3f) -> vec3f {
  var c = vec3f(0.012, 0.006, 0.008) + params.color * pow(saturate(-r.y), 2.0) * 0.45;
  c += vec3f(1.0, 0.96, 0.93) * softbox(r, normalize(vec3f(-0.6, 0.55, 0.55)), 0.16, 0.42) * 1.5;
  c += vec3f(1.0, 0.75, 0.75) * softbox(r, normalize(vec3f(0.85, 0.1, 0.35)), 0.06, 0.7) * 1.1;
  c += vec3f(1.0, 0.9, 0.9) * softbox(r, normalize(vec3f(0.1, 0.95, -0.1)), 0.5, 0.2) * 0.9;
  c += params.color * softbox(r, normalize(vec3f(-0.8, -0.3, -0.4)), 0.5, 0.5) * 1.6;
  // Thin ribbons of light: they are what draws the surface relief.
  let ribbon = smoothstep(0.93, 1.0, sin(r.y * 9.0 + r.x * 3.0)) * saturate(r.z + 0.3);
  c += mix(params.color, vec3f(1.0, 0.8, 0.8), 0.35) * ribbon * 0.45;
  return c * params.glow;
}

fn background(p: vec2f) -> vec3f {
  let r = length(p - vec2f(0.0, -0.02));
  var c = vec3f(0.047, 0.045, 0.047);
  c += params.color * 0.17 * exp(-r * r * 5.5);
  c += params.color * 0.05 * exp(-pow((p.y + 0.4) * 9.0, 2.0));
  return c;
}

fn scene(p2: vec2f) -> vec3f {
  let ro = vec3f(0.0, 0.0, 5.0);
  let rd = normalize(vec3f(p2 * 0.66, -1.0));
  let base = background(p2);
  var t = 2.4;
  var hitFound = false;
  var near = 10.0;
  for (var i = 0; i < 110; i++) {
    let d = map(ro + rd * t);
    near = min(near, d);
    if (d < 0.0018) { hitFound = true; break; }
    t += d * 0.7;
    if (t > 7.5) { break; }
  }
  if (!hitFound) {
    return base + params.color * 0.22 * exp(-max(near, 0.0) * 9.0);
  }
  let p = ro + rd * t;
  let n = normal(p);
  let v = -rd;
  let r = reflect(rd, n);
  let nv = saturate(dot(n, v));
  let fres = 0.05 + 0.95 * pow(1.0 - nv, 4.0);
  // The thinner the liquid at that point, the more light passes through.
  let thin = saturate(1.0 + map(p - n * 0.35) / 0.35);
  let occlusion = saturate(map(p + n * 0.25) / 0.25);
  var c = params.color * (0.05 + 0.34 * saturate(dot(n, normalize(vec3f(-0.5, 0.7, 0.6))))) * (0.45 + 0.55 * occlusion);
  c += params.color * params.color * thin * 1.2;
  c += params.color * pow(1.0 - nv, 2.0) * 0.55;
  c += studio(r) * (0.16 + fres);
  c += vec3f(1.0) * pow(saturate(dot(r, normalize(vec3f(-0.35, 0.5, 0.8)))), 220.0) * 1.4;
  return c;
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  var p = aspect_uv(px);
  var color: vec3f;
  if (params.halftone == 1u) {
    // Halftone dots, like the art on the Blood site.
    let cell = 7.0 * frame.dpr;
    let center = (floor(px / cell) + 0.5) * cell;
    let c = scene(aspect_uv(center));
    let weight = sqrt(saturate(luma(c) * 2.2));
    let radius = cell * 0.62 * weight;
    let point = smoothstep(radius + 0.7, radius - 0.7, length(px - center));
    color = vec3f(0.047, 0.045, 0.047) + min(c * 1.9, vec3f(1.0)) * point;
  } else {
    color = scene(p);
  }
  color = color / (1.0 + color * 0.18);
  color *= 1.0 - 0.35 * dot(p * 0.8, p * 0.8);
  color += grain(px, 0.025);
  return vec4f(color, 1.0);
}
