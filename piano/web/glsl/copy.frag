#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D from;
void main() { color = texture(from, uv); }
