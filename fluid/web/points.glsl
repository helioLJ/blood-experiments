#version 300 es
precision highp float;
in vec4 vColor;
out vec4 color;
uniform float uTail;
void main() {
  float a = 1.0;
  if (uTail < 0.5) a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
  color = vec4(vColor.rgb * a, 1.0);
}
