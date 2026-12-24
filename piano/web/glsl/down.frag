#version 300 es
// Half the resolution on each bloom step. On the first, only what really glows gets through.
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D from;
uniform vec2 px;
uniform float cut;
void main() {
  vec3 c = texture(from, uv).rgb * 0.5;
  c += (texture(from, uv + px).rgb + texture(from, uv - px).rgb + texture(from, uv + vec2(px.x, -px.y)).rgb + texture(from, uv + vec2(-px.x, px.y)).rgb) * 0.125;
  if (cut > 0.0) {
    float l = max(c.r, max(c.g, c.b));
    c *= smoothstep(cut * 0.55, cut * 1.7, l);
  }
  color = vec4(c, 1.0);
}
