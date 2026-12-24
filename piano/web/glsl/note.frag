#version 300 es
precision highp float;
in vec2 local;
in float py;
flat in vec2 middle;
flat in vec4 data;
flat in float baseY;
uniform float keyboardY, clock, topY;
out vec4 color;

const vec3 VOICE[4] = vec3[](vec3(1.0, 0.56, 0.12), vec3(1.0, 0.055, 0.19), vec3(0.14, 0.31, 1.0), vec3(0.06, 0.9, 0.62));

float luck(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(luck(i), luck(i + vec2(1, 0)), f.x), mix(luck(i + vec2(0, 1)), luck(i + 1.0), f.x), f.y);
}

void main() {
  vec3 base = VOICE[int(data.x)];
  float force = data.y, sounding = data.z, black = data.w;
  // The middle voice is soft in the music: a floor of glow so it does not vanish.
  bool middleVoice = int(data.x) == 1;
  if (middleVoice) { force = max(force, 0.6); base += vec3(0.05, 0.03, 0.03); }
  if (black > 0.5) base *= middleVoice ? 0.85 : 0.62;
  float radius = min(min(middle.x, middle.y), 6.0);
  vec2 q = abs(local) - middle + radius;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
  float inside = clamp(0.5 - d, 0.0, 1.0);

  // Body: translucent in the middle, lit rim, a vein of light running inside.
  float nx = local.x / max(middle.x, 1.0);
  float ny = local.y / max(middle.y, 1.0);
  float volume = 1.0 - nx * nx * 0.55;
  float vein = noise(vec2(local.x * 0.22, (local.y - clock * 30.0) * 0.045));
  vec3 body = base * (0.20 + 0.62 * force) * volume * (0.75 + 0.55 * vein) * (1.0 + 0.45 * smoothstep(0.2, 1.0, ny));
  float rim = smoothstep(2.6, 0.0, abs(d + 1.3));
  body += mix(base, vec3(1.0), 0.35) * rim * (0.45 + 0.5 * force);
  body += mix(base, vec3(1.0), 0.65) * exp(-pow((nx + 0.45) * 5.0, 2.0)) * 0.18;
  // Bright head on the end that is about to strike.
  float pe = middle.y - local.y;
  body += mix(base, vec3(1.0), 0.6) * exp(-max(pe, 0.0) / 7.0) * (0.35 + force);
  body *= 1.0 + sounding * 0.75;

  float halo = exp(-max(d, 0.0) / (5.0 + 6.0 * sounding)) * smoothstep(34.0, 4.0, d) * (1.0 - inside) * (0.11 + 0.26 * sounding + 0.1 * force);
  // On crossing the line, the foot of the bar crumbles into grains of light.
  float above = keyboardY - py;
  float grain = noise(vec2(local.x * 0.45, (py + clock * 140.0) * 0.16));
  float breakup = sounding * smoothstep(46.0, 0.0, above);
  inside *= 1.0 - breakup * smoothstep(0.72, 0.28, grain + above / 80.0);
  body += mix(base, vec3(1.0), 0.6) * breakup * smoothstep(0.62, 0.9, grain) * 2.2;
  float fade = smoothstep(topY - 40.0, topY + 70.0, py);
  if (py > keyboardY - 3.0) discard;
  color = vec4(body * inside + base * halo, inside * 0.92) * fade;
}
