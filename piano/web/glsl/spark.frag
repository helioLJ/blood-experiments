#version 300 es
precision highp float;
in vec3 ink;
in vec2 q;
out vec4 color;
void main() {
  float head = smoothstep(-1.0, 1.0, q.x);
  color = vec4(ink * smoothstep(1.0, 0.0, abs(q.y)) * head * smoothstep(1.0, 0.6, q.x), 0.0);
}
