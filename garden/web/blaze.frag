// The blaze: paints the heat field that Blood makes rise, with noise that rises too.
uniform sampler2D uHeat;
uniform vec2 uGrid, uScreen, uOff;
uniform float uEsc, uT;
out vec4 color;
float heat(vec2 q) { return texture(uHeat, q / (floor(uGrid / 2.0) * 2.0)).r; }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y);
  vec2 q = (px - uOff) / uEsc;
  vec2 crooked = vec2(noise(q * 0.13 + vec2(0.0, uT * 2.6)) - 0.5, noise(q * 0.11 + vec2(9.0, uT * 3.4)) - 0.5) * vec2(7.0, 6.0);
  float h = heat(q + crooked);
  if (h < 0.04) discard;
  float tongues = fbm(vec2(q.x * 0.22, q.y * 0.09 + uT * 3.8));
  float v = h * (0.45 + 1.15 * tongues);
  float a = smoothstep(0.13, 0.36, v) * 0.84;
  if (a <= 0.0) discard;
  vec3 c = mix(vec3(0.62, 0.07, 0.03), vec3(1.0, 0.34, 0.01), smoothstep(0.16, 0.42, v));
  c = mix(c, vec3(1.0, 0.58, 0.03), smoothstep(0.36, 0.62, v));
  c = mix(c, vec3(1.0, 0.82, 0.28), smoothstep(0.60, 0.92, v));
  // At the root of the flame the gas is still bluish.
  float root = smoothstep(0.55, 0.85, h) * (1.0 - smoothstep(0.15, 0.45, heat(q + crooked + vec2(0.0, 3.5))));
  c = mix(c, vec3(0.30, 0.36, 0.95), root * 0.45);
  color = vec4(c * a, a);
}
