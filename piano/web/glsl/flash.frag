#version 300 es
precision highp float;
in vec2 q;
flat in vec2 d;
out vec4 color;
const vec3 VOICE[4] = vec3[](vec3(1.0, 0.58, 0.14), vec3(1.0, 0.07, 0.2), vec3(0.16, 0.36, 1.0), vec3(0.08, 0.95, 0.66));
void main() {
  vec3 v = VOICE[int(d.y)];
  float nucleus = exp(-(q.x * q.x * 22.0 + q.y * q.y * 110.0));
  float aura = exp(-(q.x * q.x * 5.0 + q.y * q.y * 6.0));
  float scratch = exp(-abs(q.y) * 40.0) * pow(max(1.0 - abs(q.x), 0.0), 3.0);
  vec3 c = mix(v, vec3(1.0), 0.6) * nucleus * 1.05 + v * aura * 0.22 + v * scratch * 0.7;
  color = vec4(c * d.x * smoothstep(1.0, 0.7, max(abs(q.x), abs(q.y))), 0.0);
}
