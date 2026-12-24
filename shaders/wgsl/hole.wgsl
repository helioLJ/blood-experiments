// @shader name("Black hole") tags(animated)
// @about("Gravity bends the light: the far side of the disc shows up on top. The mouse changes the angle.")
struct Params {
  // @folder("Disc")
  // @color default(#ff6a1f) label("Ember")
  ember: vec3f,
  // @color default(#fff0d0) label("Hot part")
  hot: vec3f,
  // @range(5, 14) step(0.1) default(9.5) label("Size")
  rim: f32,
  // @range(0.3, 3) step(0.05) default(1.0) label("Luminosity")
  light: f32,
  // @folder("Camera")
  // @range(9, 30) step(0.1) default(17) label("Distance")
  far: f32,
  // @range(0, 1) step(0.01) default(0.7) label("Doppler effect")
  doppler: f32,
}

fn stars(d: vec3f) -> vec3f {
  var c = vec3f(0.0);
  let g = d * 90.0;
  let cellId = floor(g);
  let h = hash33(cellId);
  let dist = length(fract(g) - 0.25 - 0.5 * h);
  c += mix(vec3f(0.65, 0.78, 1.0), vec3f(1.0, 0.82, 0.66), h.y) * smoothstep(0.22, 0.0, dist) * pow(h.z, 9.0) * 3.0;
  let g2 = d * 34.0;
  let h2 = hash33(floor(g2) + 7.0);
  c += vec3f(1.0, 0.95, 0.9) * smoothstep(0.12, 0.0, length(fract(g2) - 0.25 - 0.5 * h2)) * step(0.93, h2.z) * 1.6;
  // A band of nebula crossing the sky.
  let band = exp(-pow(dot(d, normalize(vec3f(0.25, 1.0, 0.35))) * 3.2, 2.0));
  let n = gnoise3(d * 3.0) + 0.5 * gnoise3(d * 7.0) + 0.25 * gnoise3(d * 15.0);
  c += mix(vec3f(0.10, 0.05, 0.22), vec3f(0.32, 0.07, 0.12), saturate(n + 0.5)) * band * saturate(n + 0.55) * 0.75;
  return c;
}

// Color and opacity of the disc at point q (in the plane y = 0).
fn disc(q: vec3f, v: vec3f) -> vec4f {
  let r = length(q.xz);
  if (r < 2.3 || r > params.rim) { return vec4f(0.0); }
  let ang = atan2(q.z, q.x);
  // Closer to the center it spins faster (Kepler).
  let spin = ang * 1.0 + frame.time * 3.2 * pow(r, -1.5);
  let dir = vec2f(cos(spin), sin(spin));
  var n = 0.55 * gnoise3(vec3f(dir * 1.6, r * 1.3));
  n += 0.35 * gnoise3(vec3f(dir * 3.0, r * 3.4));
  n += 0.25 * gnoise3(vec3f(dir * 5.0, r * 7.5));
  let veins = saturate(0.55 + n * 1.3);
  let inside = smoothstep(2.3, 3.1, r);
  let outside = 1.0 - smoothstep(params.rim * 0.6, params.rim, r);
  let heat = pow(3.0 / r, 1.7);
  var c = mix(params.ember * 0.75, params.hot, saturate(heat * 0.9 - 0.15));
  c = mix(c, params.ember * vec3f(0.55, 0.12, 0.2), smoothstep(4.0, params.rim, r));
  // The side coming toward us shines brighter.
  let vel = normalize(vec3f(-q.z, 0.0, q.x)) * sqrt(0.5 / max(r - 1.0, 1.0));
  let beta = dot(vel, -normalize(v));
  let dop = pow(1.0 / max(1.0 - beta * params.doppler, 0.2), 3.0);
  let glow = veins * veins * (0.4 + 2.6 * heat) * dop * params.light;
  let a = saturate(inside * outside * (0.3 + 0.9 * veins));
  return vec4f(c * glow * inside * outside, a);
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let p = aspect_uv(px);
  let incl = 0.16 + (0.5 - frame.pointer.y) * 1.1;
  let az = (frame.pointer.x - 0.5) * 3.0;
  let ro = vec3f(sin(az) * cos(incl), sin(incl), cos(az) * cos(incl)) * params.far;
  let front = normalize(-ro);
  var side = normalize(cross(front, vec3f(0.0, 1.0, 0.0)));
  var up = cross(side, front);
  // Tilts the frame, so the disc cuts the screen diagonally.
  let q2 = rot2(p, -0.16);
  var v = normalize(front * 1.25 + side * q2.x + up * q2.y);
  var x = ro;
  let h = cross(x, v);
  let h2 = dot(h, h);

  var color = vec3f(0.0);
  var alpha = 0.0;
  var fell = false;
  var near = 100.0;
  for (var i = 0; i < 240; i++) {
    let r2 = dot(x, x);
    let r = sqrt(r2);
    if (r < 1.02) { fell = true; break; }
    if (r > params.far + 4.0 && dot(x, v) > 0.0) { break; }
    var dt = clamp(0.07 * r, 0.035, 1.6);
    if (r < params.rim + 1.0) { dt = min(dt, max(abs(x.y) * 0.5, 0.06) + 0.02 * r); }
    v += -1.5 * h2 * x / (r2 * r2 * r) * dt;
    let fresh = x + v * dt;
    near = min(near, r);
    if (x.y * fresh.y < 0.0) {
      let k = x.y / (x.y - fresh.y);
      let d = disc(mix(x, fresh, k), v);
      color += d.rgb * d.a * (1.0 - alpha);
      alpha += d.a * (1.0 - alpha);
      if (alpha > 0.985) { break; }
    }
    x = fresh;
  }
  if (!fell) { color += stars(normalize(v)) * (1.0 - alpha); }
  // Halo of the photon ring.
  color += params.ember * exp(-pow((near - 1.55) * 3.5, 2.0)) * 0.22 * params.light * (1.0 - alpha);
  color = 1.0 - exp(-color * 1.15);
  color = pow(color, vec3f(0.95, 1.02, 1.05));
  color += grain(px, 0.018);
  return vec4f(color, 1.0);
}
