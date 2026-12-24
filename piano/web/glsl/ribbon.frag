#version 300 es
precision highp float;
in vec2 p;
flat in vec2 a, b, f;
uniform float keyboardY, topY, clock;
out vec4 color;
void main() {
  if (p.y > keyboardY - 3.0) discard;
  vec2 ab = b - a;
  float u = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
  float d = length(p - a - ab * u);
  float force = mix(f.x, f.y, u);
  float wave = 0.75 + 0.25 * sin(p.y * 0.055 + clock * 7.0);
  float nucleus = exp(-d * d / (0.7 + 2.6 * force));
  float halo = exp(-d / (3.0 + 6.0 * force)) * smoothstep(19.0, 6.0, d);
  float near = exp(-(keyboardY - p.y) / 160.0);
  vec3 c = vec3(1.0, 0.82, 0.48) * nucleus * (0.30 + 0.35 * force) + vec3(1.0, 0.45, 0.09) * halo * (0.10 + 0.20 * force);
  color = vec4(c * wave * (0.8 + near) * smoothstep(topY - 30.0, topY + 80.0, p.y), 0.0);
}
