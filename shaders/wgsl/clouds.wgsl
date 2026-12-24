// @shader name("Sea of clouds") tags(animated)
// @about("A flight above the clouds in the late afternoon. The mouse moves the sun and the camera.")
struct Params {
  // @folder("Sky")
  // @color default(#2a3f7a) label("Upper sky")
  zenith: vec3f,
  // @color default(#ff8a4c) label("Horizon")
  horizon: vec3f,
  // @color default(#ffd9a0) label("Sun")
  sun: vec3f,
  // @folder("Clouds")
  // @range(0, 1) step(0.01) default(0.68) label("Coverage")
  coverage: f32,
  // @range(0.4, 2.5) step(0.05) default(1.0) label("Thickness")
  thickness: f32,
  // @range(0, 3) step(0.05) default(1.0) label("Wind")
  wind: f32,
}

fn h3(i: vec3i) -> f32 {
  var n = (u32(i.x) * 1597334673u) ^ (u32(i.y) * 3812015801u) ^ (u32(i.z) * 2798796415u);
  n = (n ^ (n >> 15u)) * 2246822519u;
  n = (n ^ (n >> 13u)) * 3266489917u;
  return f32(n >> 8u) * (1.0 / 16777216.0);
}

fn noise(x: vec3f) -> f32 {
  let fl = floor(x);
  let i = vec3i(fl);
  var f = x - fl;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h3(i), h3(i + vec3i(1, 0, 0)), f.x), mix(h3(i + vec3i(0, 1, 0)), h3(i + vec3i(1, 1, 0)), f.x), f.y),
    mix(mix(h3(i + vec3i(0, 0, 1)), h3(i + vec3i(1, 0, 1)), f.x), mix(h3(i + vec3i(0, 1, 1)), h3(i + vec3i(1, 1, 1)), f.x), f.y),
    f.z);
}

// 3D noise: r is smooth (wide relief); g, b and a are ever smaller "lumps" (cauliflower).
// On this page the line marked with @texture becomes a read from a 128³ texture computed
// once on the GPU; the body written here is the simple version, for running this file elsewhere.
fn sample(x: vec3f) -> vec4f { return vec4f(noise(x * 4.0), noise(x * 4.0), noise(x * 8.0), noise(x * 16.0)); } // @texture

// Positive inside the cloud, negative outside; near zero is the surface.
// `thin` (0 to 1) enables the small lumps, which from afar would only add noise.
fn field(p: vec3f, thin: f32) -> f32 {
  let wind = frame.time * params.wind;
  let q = p + vec3f(wind * 0.09, 0.0, wind * 0.04);
  let wide = sample(vec3f(q.x * 0.043, 0.37, q.z * 0.043));
  let tower = smoothstep(0.36, 0.72, wide.r);
  let top = -0.95 + (1.45 * tower * tower + 0.25 * tower) * params.thickness;
  let medium = sample(q * 0.105);
  var d = top - p.y + (medium.g - 0.56) * 1.55 + (params.coverage - 0.68) * 1.6;
  if (d > -0.75 && d < 0.9) {
    let segment = sample(q * 0.29 + vec3f(0.31, wind * 0.004, 0.17));
    d += (segment.b - 0.55) * 0.62;
    if (thin > 0.0 && d > -0.22 && d < 0.35) {
      // Erosion only at the edge: this frays the outline without piercing the core.
      let tiny = sample(q * 0.83 + vec3f(0.0, -wind * 0.012, 0.0));
      d += ((tiny.a - 0.55) * 0.2 + (tiny.b - 0.55) * 0.07) * thin;
    }
  }
  // There is always a sheet below: the gaps show more cloud, never the ground.
  return max(d, -1.75 + (medium.r - 0.5) * 0.7 - p.y);
}

fn sky(rd: vec3f, ds: vec3f) -> vec3f {
  let alt = max(rd.y, 0.0);
  var c = mix(params.horizon, params.zenith, pow(saturate(alt * 2.6), 0.6));
  c = mix(c, params.zenith * 0.35, saturate(alt * 1.4 - 0.25));
  let s = saturate(dot(rd, ds));
  c += params.sun * (pow(s, 1600.0) * 3.0 + pow(s, 120.0) * 0.6 + pow(s, 8.0) * 0.28);
  return c;
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let p = aspect_uv(px);
  let m = frame.pointer - 0.5;
  let ds = normalize(vec3f(m.x * 1.6, 0.14 - m.y * 0.35, -1.0));
  // The modeling light comes from the sun's side and slightly above: the tops light up.
  let light = normalize(ds + vec3f(-1.0, 0.75, 0.75));
  let ro = vec3f(m.x * 2.0, 1.65, -frame.time * 0.55);
  let rd = normalize(vec3f(p.x * 1.25 + m.x * 0.35, p.y * 1.25 - 0.13, -1.0));
  let sun_seen = saturate(dot(rd, ds));
  let haze = sky(vec3f(rd.x, 0.015, rd.z), ds);
  let violet = params.zenith * 0.62 + vec3f(0.07, 0.02, 0.1);
  let bright = params.zenith * 0.55 + params.horizon * 0.3 + vec3f(0.05, 0.03, 0.12);

  var sum = vec4f(0.0);
  if (rd.y < 0.03) {
    var t = 0.6;
    if (rd.y < -0.01) { t = max(t, (1.5 - ro.y) / rd.y); }
    for (var i = 0; i < 110; i++) {
      let q = ro + rd * t;
      if (sum.a > 0.985 || t > 42.0 || q.y < -2.6) { break; }
      let thin = saturate((11.0 - t) / 6.0);
      let d = field(q, thin);
      // Half width of the soft edge: grows with distance, like the pixel size.
      let w = 0.032 + t * 0.0055;
      if (d > -w) {
        let a = saturate((d + w) / (2.0 * w)) * 0.5;
        let l1 = field(q + light * 0.16, thin);
        let l2 = field(q + light * 0.65, 0.0);
        let diff = saturate((d - l1) * 3.2 + 0.18);
        let shadow = 1.0 - saturate(l2 * 1.5 + 0.1);
        let high = saturate((q.y + 1.2) / 1.9);
        var c = mix(violet, bright, high * high);
        // Gaps between the lumps are more closed.
        c *= 0.82 + 0.18 * saturate(1.0 - l1 * 2.5);
        let gold = params.sun * (params.horizon * 0.7 + vec3f(0.3));
        c += gold * diff * (0.12 + 0.88 * shadow) * (0.45 + 0.75 * high);
        // Silver lining: right behind this point, along the line of sight, it is already sky.
        let edge = saturate(-field(q + rd * 0.5, 0.0) * 2.5);
        c += params.sun * edge * (pow(sun_seen, 5.0) * 1.1 + 0.08) * (0.4 + 0.6 * shadow);
        c = mix(c, haze, 1.0 - exp(-t * t * 0.0011));
        sum += vec4f(c * a, a) * (1.0 - sum.a);
        t += 0.01 + t * 0.0052;
      } else {
        t += max(-d * 0.42, 0.012 + t * 0.008);
      }
    }
  }
  // What is left is the sea far away, already in the haze; above the horizon it is sky.
  let far = mix(violet * 0.6 + bright * 0.4, haze, 0.82 + 0.18 * saturate(1.0 + rd.y * 12.0));
  let background = mix(sky(rd, ds), far, saturate(-rd.y * 45.0));
  var color = sum.rgb + background * (1.0 - sum.a);
  // Sun rays scattered in the air.
  color += params.sun * params.horizon * pow(sun_seen, 14.0) * 0.2;
  color = saturate(color / (1.0 + color * 0.2) * 1.04);
  color = mix(color, color * color * (3.0 - 2.0 * color), vec3f(0.25));
  color *= 1.0 - 0.18 * dot(p * 0.8, p * 0.8);
  color += grain(px, 0.012);
  return vec4f(color, 1.0);
}
