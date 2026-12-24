// @shader name("Kaleidoscope tunnel") tags(animated)
// @about("A mirrored neon tunnel. The mouse bends the tunnel; change the number of petals.")
struct Params {
  // @folder("Shape")
  // @range(3, 16) step(1) default(8) label("Petals")
  petals: f32,
  // @range(-2, 2) step(0.01) default(0.5) label("Twist")
  twist: f32,
  // @range(1, 6) step(1) default(4) label("Layers")
  layers: f32,
  // @folder("Color")
  // @color default(#ff1f4b) label("Neon")
  neon: vec3f,
  // @color default(#7b2bff) label("Background")
  violet: vec3f,
  // @color default(#ffc46b) label("Spark")
  spark: vec3f,
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let p0 = aspect_uv(px);
  let m = frame.pointer - 0.5;
  let t = frame.time;
  // The vanishing point follows the mouse; far from it the offset disappears.
  let escape = vec2f(m.x, -m.y) * 0.9;
  var p = p0 - escape * exp(-dot(p0, p0) * 3.0);
  let r = max(length(p), 0.001);
  var a = atan2(p.y, p.x);
  let background_z = 0.32 / r;
  a += params.twist * (background_z * 0.35 + 0.15 * sin(t * 0.3));
  // Mirrors the angle into equal wedges.
  let slice = TAU / params.petals;
  a = abs((fract(a / slice + 0.5) - 0.5) * slice);
  var q = vec2f(a * params.petals / PI, background_z * 1.6 + t * 0.55);

  var color = vec3f(0.0);
  // How much of the drawing fits in a pixel: near the center the tunnel shrinks and this grows.
  let pixel = 1.0 / frame.resolution.y;
  var thinness = max(0.51 / (r * r), params.petals / (PI * r)) * pixel;
  for (var i = 0.0; i < params.layers; i += 1.0) {
    let visible = 1.0 - smoothstep(0.05, 0.22, thinness);
    let cellId = floor(q);
    var f = fract(q) - 0.5;
    f.x = abs(f.x);
    let h = hash12(cellId + i * 17.0);
    let diamond = abs(f.x + abs(f.y) - 0.36 - 0.1 * sin(t + h * 6.0));
    let ring = abs(length(f) - 0.2 - 0.12 * h);
    let trace = mix(diamond, ring, step(0.5, h));
    let light = mix(0.075, (0.006 + thinness * 0.5) / (trace + 0.006 + thinness * 0.9), visible);
    let wave = 0.5 + 0.5 * sin(background_z * 2.0 - t * 1.6 + i * 1.7 + h * 2.0);
    var tone = mix(params.violet, params.neon, wave);
    tone = mix(tone, params.spark, pow(wave, 6.0));
    color += tone * light * (1.0 - i * 0.12) * (0.35 + 0.65 * wave);
    color += params.spark * smoothstep(0.07 + thinness, 0.0, length(f)) * step(0.82, h) * 0.8 * visible;
    q = vec2f(f.x * 1.9 + 0.3 * sin(t * 0.21), q.y * 1.45 + 0.37);
    thinness *= 1.75;
  }
  // Darkens the end of the tunnel and lights a sun way back there.
  color *= smoothstep(0.0, 0.22, r);
  color += params.neon * 0.022 / (r + 0.035) * (0.8 + 0.2 * sin(t * 2.0));
  color += params.violet * 0.06 * r;
  color = 1.0 - exp(-color * 1.25);
  color += grain(px, 0.02);
  return vec4f(color, 1.0);
}
