// @shader name("Fractal heart") tags(animated)
// @about("A Mandelbulb that breathes. Rotate it with the mouse; the power changes its whole shape.")
struct Params {
  // @folder("Shape")
  // @range(2, 10) step(0.05) default(8) label("Power")
  power: f32,
  // @range(0, 1) step(0.01) default(0.35) label("Breathing")
  pulse: f32,
  // @range(1.5, 4) step(0.05) default(2.9) label("Distance")
  zoom: f32,
  // @folder("Color")
  // @color default(#ff2a4d) label("Ember")
  ember: vec3f,
  // @color default(#ffb45e) label("Gold")
  gold: vec3f,
  // @color default(#3a1a78) label("Shadow")
  shadow: vec3f,
}

// One round of the formula: z -> z^n + c, in spherical coordinates. z.w stores the derivative.
fn back(z: vec4f, c: vec3f, expo: f32) -> vec4f {
  let r = length(z.xyz);
  if (r > 2.0) { return z; }
  let th = acos(clamp(z.y / r, -1.0, 1.0)) * expo;
  let ph = atan2(z.x, z.z) * expo;
  let rn = pow(r, expo - 1.0);
  let dr = rn * expo * z.w + 1.0;
  let nz = rn * r * vec3f(sin(th) * sin(ph), cos(th), sin(th) * cos(ph)) + c;
  return vec4f(nz, dr);
}

fn map(p: vec3f, expo: f32) -> f32 {
  var z = vec4f(p, 1.0);
  z = back(z, p, expo);
  z = back(z, p, expo);
  z = back(z, p, expo);
  z = back(z, p, expo);
  z = back(z, p, expo);
  z = back(z, p, expo);
  z = back(z, p, expo);
  let r = length(z.xyz);
  return 0.5 * log(max(r, 0.0001)) * r / z.w;
}

// Smallest distance the orbit came to the axes: becomes the surface color.
fn mark(a: vec2f, z: vec4f) -> vec2f {
  return min(a, vec2f(length(z.xz), abs(z.y)));
}

fn trap(p: vec3f, expo: f32) -> vec2f {
  var z = back(vec4f(p, 1.0), p, expo);
  var a = mark(vec2f(10.0), z);
  z = back(z, p, expo);
  a = mark(a, z);
  z = back(z, p, expo);
  a = mark(a, z);
  z = back(z, p, expo);
  a = mark(a, z);
  z = back(z, p, expo);
  a = mark(a, z);
  return a;
}

fn turn(p: vec3f, ax: f32, ay: f32) -> vec3f {
  var q = p;
  let a = rot2(q.yz, ax);
  q.y = a.x; q.z = a.y;
  let b = rot2(q.xz, ay);
  q.x = b.x; q.z = b.y;
  return q;
}

fn normal(p: vec3f, e: f32, expo: f32) -> vec3f {
  let k = vec2f(e, -e);
  return normalize(k.xyy * map(p + k.xyy, expo) + k.yyx * map(p + k.yyx, expo) + k.yxy * map(p + k.yxy, expo) + k.xxx * map(p + k.xxx, expo));
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let expo = params.power + params.pulse * sin(frame.time * 0.35);
  let p = aspect_uv(px);
  let ax = (frame.pointer.y - 0.5) * 2.4 - 0.35;
  let ay = (frame.pointer.x - 0.5) * 5.0 + frame.time * 0.12;
  let ro = turn(vec3f(0.0, 0.0, params.zoom), ax, ay);
  let rd = turn(normalize(vec3f(p * 1.05, -1.0)), ax, ay);

  // Enters straight into the sphere enclosing the fractal.
  let b = dot(ro, rd);
  let h = b * b - (dot(ro, ro) - 1.7);
  var t = max(0.0, -b - sqrt(max(h, 0.0)));
  var glow = 0.0;
  var steps = 0;
  var hitFound = false;
  if (h > 0.0) {
    for (var i = 0; i < 130; i++) {
      let d = map(ro + rd * t, expo);
      glow += exp(-d * 28.0);
      steps = i;
      if (d < 0.00045 * t) { hitFound = true; break; }
      t += d * 0.9;
      if (t > params.zoom + 1.5) { break; }
    }
  }
  var color = params.shadow * 0.16 * (1.0 - length(p)) + vec3f(0.018, 0.012, 0.02);
  if (hitFound) {
    let q = ro + rd * t;
    let tr = trap(q, expo);
    let n = normal(q, 0.0009 * t, expo);
    let light = normalize(turn(vec3f(-0.6, 0.6, 0.7), ax, ay));
    let oc = pow(saturate(1.0 - f32(steps) / 110.0), 1.6);
    let oc2 = saturate(map(q + n * 0.06, expo) / 0.05);
    var base = mix(params.ember, params.gold, smoothstep(0.35, 0.85, tr.x));
    base = mix(base, params.shadow, smoothstep(0.35, 0.0, tr.y) * 0.85);
    let diff = saturate(dot(n, light));
    let rim = pow(saturate(1.0 + dot(n, rd)), 3.0);
    color = base * (0.05 + 1.35 * diff) * (0.25 + 0.75 * oc2) * oc;
    color += params.shadow * (0.5 + 0.5 * n.y) * 0.55 * oc;
    color += params.ember * rim * 0.55 * oc;
    color += params.gold * pow(saturate(dot(reflect(rd, n), light)), 28.0) * 0.8 * oc;
  }
  color += params.ember * glow * 0.0085;
  color = color / (1.0 + color * 0.25);
  color = pow(color, vec3f(0.9));
  color += grain(px, 0.02);
  return vec4f(color, 1.0);
}
