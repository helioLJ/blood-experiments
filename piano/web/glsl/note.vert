#version 300 es
// One bar of light per note. All in pixels, with room for the halo.
precision highp float;
layout(location = 0) in vec4 ret;   // x, top, width, base
layout(location = 1) in vec4 extra; // voice, force, sounding, black
uniform vec2 size;
out vec2 local;
out float py;
flat out vec2 middle;
flat out vec4 data;
flat out float baseY;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float slack = 36.0;
  vec2 a = vec2(ret.x - slack, ret.y - slack), b = vec2(ret.x + ret.z + slack, ret.w + slack);
  vec2 p = mix(a, b, corner);
  middle = vec2(ret.z, ret.w - ret.y) * 0.5;
  local = p - vec2(ret.x + middle.x, ret.y + middle.y);
  data = extra;
  py = p.y;
  baseY = ret.w;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}
