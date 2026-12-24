#version 300 es
// The melody ribbon: each stretch becomes a capsule of light between two points.
precision highp float;
layout(location = 0) in vec4 pts;  // x0, t0, x1, t1 (keyboard 0..1, seconds)
layout(location = 1) in vec2 force;
uniform vec2 size;
uniform float keyboardY, pps, c0, width;
out vec2 p;
flat out vec2 a, b, f;
void main() {
  a = vec2((pts.x - c0) * width, keyboardY - pts.y * pps);
  b = vec2((pts.z - c0) * width, keyboardY - pts.w * pps);
  f = force;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float slack = 20.0;
  p = mix(min(a, b) - slack, max(a, b) + slack, corner);
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}
