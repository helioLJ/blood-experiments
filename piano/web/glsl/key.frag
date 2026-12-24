#version 300 es
precision highp float;
in vec2 local;
flat in vec2 side;
flat in vec4 glow;
flat in vec2 info;
uniform sampler2D lights; // 88 x 1: the color of whoever is playing, so light leaks onto the neighbors
out vec4 color;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  float w = side.x, h = side.y;
  float ap = glow.a;                 // 0..1 pressed down
  float x = local.x / w, y = local.y / h;
  float global = info.y + local.x / w * 0.012;
  vec3 neighbor = vec3(0.0);
  for (int i = -2; i <= 2; i++) neighbor += texture(lights, vec2(global + float(i) * 0.008, 0.5)).rgb * (1.0 - abs(float(i)) / 3.0);
  neighbor /= 3.0;

  if (info.x == 1.0) { // shadow of the black keys on the white ones
    float d = box(local - side * 0.5 - vec2(2.0, 5.0 - 3.0 * ap), side * 0.5, 4.0);
    color = vec4(0.0, 0.0, 0.0, 0.55 * smoothstep(9.0, -3.0, d));
    return;
  }
  if (info.x == 0.0) {
    float gap = 0.8;
    float d = box(local - vec2(w * 0.5, h * 0.5 - 6.0), vec2(w * 0.5 - gap, h * 0.5 + 6.0), 4.0);
    float a = clamp(0.5 - d, 0.0, 1.0);
    float lip = (0.11 - 0.075 * ap) * h;          // the front face shrinks when the key goes down
    float inFront = step(h - lip, local.y);
    vec3 ivory = mix(vec3(0.40, 0.38, 0.40), vec3(0.66, 0.63, 0.61), smoothstep(0.0, 0.8, y));
    ivory *= 0.86 + 0.14 * smoothstep(0.0, 0.13, x) * smoothstep(1.0, 0.82, x);
    ivory *= mix(0.45, 1.0, smoothstep(0.0, 0.09 + 0.05 * ap, y));           // felt shadow
    ivory += 0.07 * exp(-pow((x - 0.3) * 7.0, 2.0)) * smoothstep(0.25, 0.9, y); // lacquer reflection
    vec3 front = mix(vec3(0.36, 0.33, 0.34), vec3(0.11, 0.095, 0.11), (local.y - (h - lip)) / max(lip, 1.0));
    front += 0.22 * smoothstep(1.6, 0.0, abs(local.y - (h - lip) - 0.8));
    ivory *= 1.0 - 0.16 * pow(abs(global - 0.5) * 2.0, 2.0);   // the room light falls on the tips
    vec3 c = mix(ivory, front, inFront);
    vec3 voice = glow.rgb;
    c = mix(c, voice * (0.55 + 0.75 * smoothstep(0.1, 1.0, y)), ap * 0.88 * (1.0 - inFront * 0.4));
    c += voice * ap * 0.55 * exp(-pow((x - 0.5) * 2.6, 2.0));
    c += neighbor * 0.2 * (1.0 - ap) * (1.0 - y * 0.6);
    color = vec4(c * a, a);
    return;
  }
  // Black key: a tall block with beveled sides and a front face.
  float d = box(local - vec2(w * 0.5, h * 0.5 - 5.0), vec2(w * 0.5, h * 0.5 + 5.0), 3.5);
  float a = clamp(0.5 - d, 0.0, 1.0);
  float lip = (0.15 - 0.09 * ap) * h;
  float bevel = min(2.6, w * 0.16);
  float top = step(local.y, h - lip);
  vec3 c = mix(vec3(0.013, 0.012, 0.018), vec3(0.042, 0.038, 0.052), smoothstep(0.1, 1.0, y));
  c += vec3(0.07, 0.065, 0.085) * exp(-pow((x - 0.33) * 6.0, 2.0)) * smoothstep(0.9, 0.3, y) * top;
  c += vec3(0.09, 0.08, 0.1) * step(local.x, bevel);
  c *= 1.0 - 0.7 * step(w - bevel, local.x);
  c = mix(mix(vec3(0.10, 0.09, 0.12), vec3(0.012), (local.y - (h - lip)) / max(lip, 1.0)), c, top);
  c += vec3(0.20, 0.18, 0.22) * smoothstep(1.5, 0.0, abs(local.y - (h - lip))) * step(bevel, local.x) * step(local.x, w - bevel);
  c = mix(c, glow.rgb * (0.22 + 0.7 * smoothstep(0.2, 1.0, y) * top), ap * 0.92);
  c += glow.rgb * ap * 0.5 * exp(-pow((x - 0.5) * 3.0, 2.0));
  c += neighbor * 0.07;
  c *= 0.82 + 0.18 * smoothstep(0.0, 0.2, y);
  color = vec4(c * a, a);
}
