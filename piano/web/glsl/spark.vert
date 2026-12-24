#version 300 es
// Each spark is a streak in the direction of motion (trail).
precision highp float;
layout(location = 0) in vec4 pos;   // x, y, vx, vy
layout(location = 1) in vec4 info;  // life, total, voice, size
uniform vec2 size;
uniform float keyboardY, c0, width;
out vec3 ink;
out vec2 q;
const vec3 VOICE[4] = vec3[](vec3(1.0, 0.62, 0.16), vec3(1.0, 0.12, 0.24), vec3(0.22, 0.45, 1.0), vec3(0.1, 1.0, 0.7));
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float k = max(info.x, 0.0) / max(info.y, 0.001);
  vec2 p = vec2((pos.x - c0) * width, keyboardY - 4.0 - pos.y * size.x);
  vec2 v = vec2(pos.z * width, -pos.w * size.x);
  float quickness = length(v);
  vec2 dir = quickness > 1.0 ? v / quickness : vec2(0.0, -1.0);
  float gros = info.x > 0.0 ? (0.6 + info.w * 1.3) * (0.35 + 0.65 * k) : 0.0;
  float trail = gros + min(quickness * 0.045, 26.0);
  p += dir * (corner.x * trail - (trail - gros)) + vec2(-dir.y, dir.x) * corner.y * gros;
  q = corner;
  ink = mix(VOICE[int(info.z)], vec3(1.0, 0.95, 0.85), k * k * 0.75) * k * 2.2 * step(0.0001, info.x);
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}
