// @shader name("Liquid metal") tags(chrome, animated)
// @about("Chrome rippling inside a photo studio. The mouse rotates the lights.")
struct Params {
  // @folder("Material")
  // @color default(#e8edf5) label("Chrome")
  chrome: vec3f,
  // @color default(#05070c) label("Shadow")
  shadow: vec3f,
  // @color default(#6f9dff) label("Tint")
  ink: vec3f,
  // @range(0, 1) step(0.01) default(0.45) label("Tint amount")
  amount: f32,
  // @folder("Surface")
  // @range(0.5, 4) step(0.1) default(1.5) label("Scale")
  scale: f32,
  // @range(0, 2) step(0.01) default(0.9) label("Fold")
  fold: f32,
  // @range(0.2, 2) step(0.01) default(1.0) label("Relief")
  relief: f32,
}

// Smooth relief: a few wide waves folded onto themselves. Smooth is what makes it look like metal.
fn height(p: vec2f, t: f32) -> f32 {
  let q = vec2f(gnoise3(vec3f(p * 0.9, t)), gnoise3(vec3f(p * 0.9 + 4.7, t * 0.8)));
  let w = p + q * params.fold * 1.3;
  return gnoise3(vec3f(w, t * 0.7)) + 0.22 * gnoise3(vec3f(w * 2.1 + q, t));
}

// Band of light with a hard edge: what makes it read as chrome.
fn band(x: f32, center: f32, halfWidth: f32, rim: f32) -> f32 {
  return smoothstep(halfWidth + rim, halfWidth - rim, abs(x - center));
}

// A studio seen in the reflection: dark background, softboxes and the ground line.
fn studio(r: vec3f, turn: f32, rim: f32) -> vec3f {
  let d = rot2(r.xy, turn);
  var c = mix(params.shadow, params.shadow * 3.0 + vec3f(0.05), saturate(d.y * 0.8 + 0.3));
  c = mix(c, params.chrome, band(d.y, 0.55, 0.17, rim) * 0.97);
  c = mix(c, params.chrome * 0.62, band(d.y, 0.12, 0.035, rim));
  c = mix(c, params.chrome * 0.34, smoothstep(-0.2, -0.2 - rim * 2.0, d.y) * smoothstep(-0.95, -0.3, d.y));
  c = mix(c, params.ink, band(d.x, -0.62, 0.11, rim) * params.amount * 1.6);
  c = mix(c, params.ink.bgr * 1.1, band(d.x, 0.7, 0.045, rim) * params.amount);
  c += params.chrome * band(d.x, 0.3, 0.02, rim) * band(d.y, -0.05, 0.4, 0.2) * 0.8;
  return c;
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let t = frame.time * 0.16;
  let p = aspect_uv(px) * params.scale * 1.5;
  let e = 0.004;
  let h = height(p, t);
  let dx = (height(p + vec2f(e, 0.0), t) - h) / e;
  let dy = (height(p + vec2f(0.0, e), t) - h) / e;
  let n = normalize(vec3f(-dx * params.relief * 0.75, -dy * params.relief * 0.75, 1.0));
  let r = reflect(vec3f(0.0, 0.0, -1.0), n);
  let turn = (frame.pointer.x - 0.5) * 2.4 + 0.5;
  // The edge of the lights is never thinner than a pixel, to avoid jaggies.
  let rim = 0.008 + 2.0 * params.scale / frame.resolution.y;
  var c = studio(r, turn, rim);
  // Grazing shine on the slopes and a point of light that follows the mouse.
  c += params.ink * pow(1.0 - saturate(n.z), 2.0) * params.amount * 0.6;
  let lamp = normalize(vec3f(frame.pointer.x - 0.5, 0.5 - frame.pointer.y, 0.55));
  c += vec3f(1.0) * pow(saturate(dot(r, lamp)), 90.0);
  c += grain(px, 0.012);
  return vec4f(c, 1.0);
}
