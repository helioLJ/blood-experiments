float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float dayOf(float h) { return smoothstep(5.0, 8.0, h) * (1.0 - smoothstep(17.6, 20.2, h)); }
float goldenOf(float h) { return exp(-pow((h - 6.6) / 1.3, 2.0)) + exp(-pow((h - 18.2) / 1.4, 2.0)); }
// The light falling from the sky, in the color of the hour.
vec3 ambienceOf(float h) {
  vec3 c = mix(vec3(0.55, 0.63, 0.96), vec3(1.02, 0.99, 0.94), dayOf(h));
  return mix(c, c * vec3(1.18, 0.86, 0.68) + vec3(0.04, 0.0, 0.0), clamp(goldenOf(h), 0.0, 1.0) * 0.75);
}
// The same wind for the whole drawing: the higher up, the more it sways.
float wind(float height, float rootX, float t) {
  float wave = sin(t * 1.5 + rootX * 0.045) * 0.65 + sin(t * 0.55 + rootX * 0.017) * 0.55 + sin(t * 3.1 + rootX * 0.11) * 0.15;
  return wave * pow(clamp(height / 70.0, 0.0, 1.4), 1.6) * 3.4;
}
