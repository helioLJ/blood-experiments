uniform sampler2D uScene, uGlow;
uniform float uForce, uBright;
uniform vec4 uWaves[8];     // x, y (0..1), age, force
uniform vec2 uScreen;
float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = v;
  float flash = 0.0;
  // The shock wave bends the image wherever it passes.
  for (int i = 0; i < 8; i++) {
    vec4 o = uWaves[i];
    if (o.w <= 0.0) continue;
    vec2 q = (v - o.xy) * vec2(uScreen.x / uScreen.y, 1.0);
    float d = length(q), radius = 0.016 + o.z * 0.0133;
    float x = (d - radius) / 0.05;
    float fade = max(1.0 - o.z / 22.0, 0.0);
    float a = exp(-x * x) * fade;
    p -= q / (d + 1e-4) * a * 0.022 * min(o.w, 2.0) * sign(x) * vec2(uScreen.y / uScreen.x, 1.0);
    flash += a * 0.12 + fade * fade * fade * exp(-d * d * 60.0) * 0.8;
  }
  vec3 c = texture(uScene, p).rgb;
  vec3 b = texture(uGlow, p).rgb;
  if (uBright > 0.5) {
    c += flash * 0.1;
  } else if (uBright < -0.5) {
    // The Blood scene comes ready: only the glow and a soft shoulder.
    c += b * uForce + flash * vec3(1.0, 0.7, 0.7);
    c = c / (1.0 + c * 0.18);
  } else {
    c += b * uForce + flash * vec3(1.0, 0.92, 0.85);
    // Film curve: highlights saturate without blowing out to flat white.
    vec3 x = c * 0.95;
    c = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    c = pow(c, vec3(0.94));
  }
  vec2 q = v - 0.5;
  c *= 1.0 - dot(q, q) * (uBright > 0.5 ? 0.22 : 0.55);
  c += (noise(v * uScreen) - 0.5) / 180.0;
  color = vec4(c, 1.0);
}
