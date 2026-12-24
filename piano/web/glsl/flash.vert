#version 300 es
precision highp float;
layout(location = 0) in vec4 ret;  // center x, width, force, voice
uniform vec2 size;
uniform float keyboardY;
out vec2 q;
flat out vec2 d;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float width = ret.y * 3.4, alt = 40.0 + 50.0 * ret.z;
  vec2 p = vec2(ret.x + c.x * width, keyboardY - 5.0 + c.y * alt);
  q = c;
  d = ret.zw;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}
