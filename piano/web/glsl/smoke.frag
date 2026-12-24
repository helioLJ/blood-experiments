#version 300 es
// Blood's grid is coarse; the fine detail comes from a noise-warped lookup.
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D grid;
uniform vec2 size;
uniform float keyboardY, clock, c0, width;

float luck(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(luck(i), luck(i + vec2(1, 0)), f.x), mix(luck(i + vec2(0, 1)), luck(i + 1.0), f.x), f.y);
}

void main() {
  vec2 p = vec2(uv.x * size.x, (1.0 - uv.y) * size.y);
  float pitch = size.x * 112.0 / 200.0;
  vec2 q = vec2(c0 + p.x / width, 1.0 - (keyboardY - p.y) / pitch);
  if (q.y < 0.0 || q.y > 1.0) discard;
  // Twists little and at a large scale: long wisps, no grainy texture.
  vec2 r = p / 95.0 + vec2(0.0, clock * 0.55);
  vec2 twist = vec2(noise(r), noise(r + 9.0)) - 0.5;
  vec2 m = q + twist * vec2(0.008, 0.018);
  vec3 c = texture(grid, m).rgb * 0.25;
  vec2 px = vec2(1.3 / 200.0, 1.3 / 112.0);
  c += (texture(grid, m + vec2(px.x, 0.0)).rgb + texture(grid, m - vec2(px.x, 0.0)).rgb + texture(grid, m + vec2(0.0, px.y)).rgb + texture(grid, m - vec2(0.0, px.y)).rgb) * 0.125;
  c += (texture(grid, m + px).rgb + texture(grid, m - px).rgb + texture(grid, m + vec2(px.x, -px.y)).rgb + texture(grid, m + vec2(-px.x, px.y)).rgb) * 0.0625;
  float wisp = 0.75 + 0.5 * noise(p / 42.0 + twist * 1.4 + vec2(0.0, clock * 1.1));
  color = vec4(pow(c, vec3(1.6)) * 0.55 * wisp * smoothstep(1.0, 0.96, q.y), 0.0);
}
