// Bloom: shrinks (with a threshold on the first step) and then adds back.
uniform sampler2D uSource;
uniform vec2 uStep;
uniform float uThreshold;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSource, v + uStep * vec2(-1, -1)).rgb + texture(uSource, v + uStep * vec2(1, -1)).rgb;
  c += texture(uSource, v + uStep * vec2(-1, 1)).rgb + texture(uSource, v + uStep * vec2(1, 1)).rgb;
  c *= 0.25;
  if (uThreshold > 0.0) { float m = max(c.r, max(c.g, c.b)); c *= max(m - uThreshold, 0.0) / (m + 1e-4); }
  color = vec4(c, 1.0);
}
