// @shader name("Ocean at dusk") tags(animated)
// @about("Waves, reflection and sun. Move the mouse up and down to change the time of day.")
struct Params {
  // @folder("Sky")
  // @color default(#ff7a3d) label("Sunset")
  sunset: vec3f,
  // @color default(#1c2e63) label("Upper sky")
  zenith: vec3f,
  // @color default(#ffc27a) label("Sun")
  sun: vec3f,
  // @folder("Sea")
  // @color default(#05222b) label("Water")
  water: vec3f,
  // @range(0.1, 1.6) step(0.01) default(0.75) label("Wave height")
  height: f32,
  // @range(0, 1) step(0.01) default(0.5) label("Clouds")
  clouds: f32,
}

fn wave(p: vec2f, dir: f32, freq: f32, vel: f32, sum: vec4f) -> vec4f {
  let d = vec2f(cos(dir), sin(dir));
  let x = dot(d, p) * freq + frame.time * vel + sum.z;
  let w = exp(sin(x) - 1.0);
  let dw = w * cos(x);
  // sum = (slope x, slope z, drag, height)
  let amp = 1.0 / pow(freq, 0.95);
  return sum + vec4f(d * dw * amp * freq, -dw * 0.35, w * amp);
}

fn sea_thick(p: vec2f) -> f32 {
  var s = vec4f(0.0);
  s = wave(p, 1.35, 0.55, 1.1, s);
  s = wave(p, 1.95, 0.85, 1.35, s);
  s = wave(p, 0.90, 1.30, 1.7, s);
  s = wave(p, 2.55, 1.95, 2.0, s);
  s = wave(p, 1.62, 2.90, 2.4, s);
  return (s.w - 1.6) * 0.36 * params.height;
}

fn sea_thin(p: vec2f, far: f32) -> vec3f {
  var s = vec4f(0.0);
  s = wave(p, 1.35, 0.55, 1.1, s);
  s = wave(p, 1.95, 0.85, 1.35, s);
  s = wave(p, 0.90, 1.30, 1.7, s);
  s = wave(p, 2.55, 1.95, 2.0, s);
  s = wave(p, 1.62, 2.90, 2.4, s);
  if (far < 90.0) {
    s = wave(p, 0.35, 4.3, 2.9, s);
    s = wave(p, 2.20, 6.4, 3.5, s);
    s = wave(p, 1.10, 9.5, 4.3, s);
  }
  if (far < 30.0) {
    s = wave(p, 2.90, 14.0, 5.2, s);
    s = wave(p, 0.20, 21.0, 6.3, s);
    s = wave(p, 1.75, 31.0, 7.6, s);
  }
  let g = s.xy * 0.20 * params.height / (1.0 + far * 0.03);
  return normalize(vec3f(-g.x, 1.0, -g.y));
}

fn sky(rd: vec3f, ds: vec3f) -> vec3f {
  let y = max(rd.y, 0.0);
  let low = saturate(1.0 - ds.y * 3.0);
  let sunset = mix(vec3f(0.75, 0.82, 0.95), params.sunset, low);
  var c = mix(sunset, params.zenith, pow(saturate(y * 2.2), 0.55));
  c = mix(c, params.zenith * 0.3, saturate(y * 1.6 - 0.2));
  let s = saturate(dot(rd, ds));
  c += params.sun * (pow(s, 6.0) * 0.25 + pow(s, 60.0) * 0.45);
  // Banded clouds, projected on a high ceiling.
  if (rd.y > 0.005 && params.clouds > 0.0) {
    let q = rd.xz / (rd.y + 0.05) * vec2f(0.55, 1.7) + vec2f(frame.time * 0.015, 0.0);
    var n = 0.5 * gnoise(q) + 0.28 * gnoise(q * 2.1 + 3.1) + 0.16 * gnoise(q * 4.3 + 7.7) + 0.09 * gnoise(q * 8.9 + 1.3);
    let cob = smoothstep(0.02, 0.45, n + (params.clouds - 0.5) * 0.6) * smoothstep(0.005, 0.09, rd.y);
    let light = params.sunset * 1.1 + params.sun * pow(s, 5.0) * 1.3;
    let body = mix(light, params.zenith * 0.55 + vec3f(0.12, 0.06, 0.1), smoothstep(0.1, 0.55, n));
    c = mix(c, body, cob * 0.88);
  }
  return c;
}

fn disc_sun(rd: vec3f, ds: vec3f) -> vec3f {
  let d = length(rd - ds);
  return mix(params.sun, vec3f(1.0, 0.95, 0.85), 0.45) * smoothstep(0.037, 0.031, d) * 1.15;
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let p = aspect_uv(px);
  let m = frame.pointer;
  let ds = normalize(vec3f((m.x - 0.5) * 0.9, 0.11 + (0.5 - m.y) * 0.38, -1.0));
  let ro = vec3f(0.0, 1.1, 0.0);
  let rd = normalize(vec3f(p.x * 1.3, p.y * 1.3 + 0.07, -1.0));
  var color: vec3f;
  if (rd.y >= -0.001) {
    color = sky(rd, ds) + disc_sun(rd, ds);
  } else {
    var t = max(0.0, (ro.y - 0.45 * params.height) / -rd.y);
    for (var i = 0; i < 90; i++) {
      let q = ro + rd * t;
      let diff = q.y - sea_thick(q.xz);
      if (diff < 0.003 * t || t > 250.0) { break; }
      t += diff * 0.75 / (abs(rd.y) + 0.22);
    }
    let q = ro + rd * t;
    let n = sea_thin(q.xz, t);
    var r = reflect(rd, n);
    r.y = abs(r.y);
    let fres = 0.03 + 0.97 * pow(1.0 - saturate(dot(n, -rd)), 5.0);
    let h = sea_thick(q.xz);
    let inside = params.water * (0.6 + 1.2 * saturate(dot(n, ds)))
      + vec3f(0.02, 0.12, 0.11) * saturate(h / max(params.height, 0.1) + 0.55) * (1.0 - saturate(t * 0.02));
    color = mix(inside, sky(r, ds), fres);
    // The sun's glittering path.
    let s = saturate(dot(r, ds));
    color += params.sun * (pow(s, 900.0) * 6.0 + pow(s, 90.0) * 0.55);
    color = mix(color, sky(normalize(vec3f(rd.x, 0.004, rd.z)), ds), 1.0 - exp(-t * t * 0.000035));
  }
  color = saturate(color / (1.0 + color * 0.28));
  color = mix(color, color * color * (3.0 - 2.0 * color), vec3f(0.3));
  color *= 1.0 - 0.28 * dot(p * 0.85, p * 0.85);
  color += grain(px, 0.018);
  return vec4f(color, 1.0);
}
