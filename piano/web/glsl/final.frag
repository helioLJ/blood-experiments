#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D scene, glow;
uniform float clock;
void main() {
  vec3 c = texture(scene, uv).rgb + texture(glow, uv).rgb * 0.62;
  // Compresses the highlights without losing their color.
  float m = max(c.r, max(c.g, c.b));
  if (m > 0.7) {
    float fresh = 0.7 + 0.3 * (1.0 - exp(-(m - 0.7) / 0.6));
    c = mix(c * fresh / m, vec3(fresh), smoothstep(1.1, 3.2, m) * 0.7);
  }
  c = pow(max(c, 0.0), vec3(1.0 / 2.0));
  vec2 v = uv - 0.5;
  c *= 1.0 - dot(v, v) * 0.34;
  c += (fract(sin(dot(gl_FragCoord.xy + fract(clock) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  color = vec4(c, 1.0);
}
