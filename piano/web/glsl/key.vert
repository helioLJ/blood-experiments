#version 300 es
precision highp float;
layout(location = 0) in vec4 ret;   // x, y, width, height (pixels)
layout(location = 1) in vec4 light;   // voice color + how far it is pressed
layout(location = 2) in vec2 kind;  // 0 white, 1 shadow, 2 black; position 0..1 on the keyboard
uniform vec2 size;
out vec2 local;
flat out vec2 side;
flat out vec4 glow;
flat out vec2 info;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float slack = kind.x == 1.0 ? 10.0 : 0.0;
  vec2 p = ret.xy - slack + corner * (ret.zw + slack * 2.0);
  local = p - ret.xy;
  side = ret.zw;
  glow = light;
  info = kind;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}
