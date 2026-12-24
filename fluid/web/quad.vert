#version 300 es
out vec2 v;
uniform float uTurnInto;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  // v.y = 0 at the top of the screen when drawing from the grid; internal textures use uFlip = 0.
  v = vec2(p.x, uTurnInto > 0.5 ? 1.0 - p.y : p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
