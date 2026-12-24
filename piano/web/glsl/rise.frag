#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D from;
uniform vec2 px;
void main() {
  vec3 c = texture(from, uv).rgb * 4.0;
  c += (texture(from, uv + vec2(px.x, 0)).rgb + texture(from, uv - vec2(px.x, 0)).rgb + texture(from, uv + vec2(0, px.y)).rgb + texture(from, uv - vec2(0, px.y)).rgb) * 2.0;
  c += texture(from, uv + px).rgb + texture(from, uv - px).rgb + texture(from, uv + vec2(px.x, -px.y)).rgb + texture(from, uv + vec2(-px.x, px.y)).rgb;
  color = vec4(c / 16.0 * 0.72, 1.0);
}
