uniform float uT, uHour, uEsc;
in vec2 vP;
flat in vec4 vD;
flat in vec4 vE;
flat in vec2 vQ;
in vec3 vLight;
out vec4 color;

vec4 stack;                       // accumulated color (premultiplied)
void over(vec3 c, float a) { a = clamp(a, 0.0, 1.0); stack = vec4(c * a, a) + stack * (1.0 - a); }
float rim(float d, float aa) { return smoothstep(aa, -aa, d); }
float ellipse(vec2 p, vec2 r) { float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }
vec2 spin(vec2 p, float a) { return vec2(cos(a) * p.x + sin(a) * p.y, -sin(a) * p.x + cos(a) * p.y); }

// A crown of petals. p in flower radii; paints onto the stack and returns it.
void crown(vec2 p, float n, float phase, float comp, float width, float tip, vec3 inside, vec3 outside, float aa) {
  float stride = 6.28318 / n;
  float ang = atan(p.y, p.x) - phase;
  float i0 = floor(ang / stride);
  for (int k = 0; k <= 1; k++) {
    float i = i0 + float(k);
    float h = fract(sin(mod(i, n) * 91.3 + phase * 7.0) * 437.5);
    vec2 r = spin(p, i * stride + phase);
    float L = comp * (0.9 + 0.18 * h);
    float u = r.x / L;
    if (u < -0.02 || u > 1.05) continue;
    float w = width * pow(max(sin(clamp(u, 0.0, 1.0) * 3.14159 * tip + (1.0 - tip) * 1.3), 0.0), 0.7);
    float d = max(abs(r.y) - w, r.x - L);
    float a = rim(d, aa);
    if (a <= 0.0) continue;
    vec3 c = mix(inside, outside, smoothstep(0.15, 0.95, u));
    c *= 0.86 + 0.22 * smoothstep(-w, w, r.y) + 0.06 * h;          // one side in shadow
    c *= 1.0 - 0.13 * rim(abs(r.y) - w * 0.10, aa) * (1.0 - u);  // vein
    c = mix(c, c * 0.72, smoothstep(-aa * 2.5, 0.0, d));           // outline
    over(c, a);
  }
}

void flower(int species, float open, float s, float aa) {
  vec2 p = vec2(vP.x, vP.y);                 // y points down
  vec3 sepal = vec3(0.20, 0.42, 0.16);
  float night = 1.0 - dayOf(uHour);
  if (species != 3 && species != 5 && open < 0.22) {
    // bud
    vec3 tip = species == 0 ? vec3(0.95, 0.9, 0.92) : species == 1 ? vec3(1.0, 0.78, 0.1) : species == 2 ? vec3(0.93, 0.2, 0.42) : vec3(0.88, 0.09, 0.16);
    float t = 0.30 + open;
    over(tip, rim(ellipse(p - vec2(0.0, -0.18), vec2(0.62, 0.85) * t), aa));
    over(sepal * 1.1, rim(ellipse(p - vec2(0.0, 0.02), vec2(0.64, 0.62) * t), aa) * step(-0.12, p.y));
    return;
  }
  float o = smoothstep(0.1, 1.0, open);
  o *= 1.0 - night * 0.18;
  if (species == 0) {                              // daisy
    vec2 q = p * vec2(1.0, 1.18);
    float L = 0.35 + 0.82 * o;
    crown(q, 15.0, s * 6.0, L, 0.135 * (0.7 + 0.3 * o), 0.82, vec3(0.83, 0.74, 0.86), vec3(0.97, 0.94, 0.95), aa);
    crown(q, 13.0, s * 6.0 + 0.24, L * 0.88, 0.135, 0.85, vec3(0.93, 0.85, 0.80), vec3(1.0, 0.99, 0.96), aa);
    float d = length(q) - 0.33;
    float points = step(0.55, hash(floor(q * 16.0 + s * 9.0)));
    over(mix(vec3(1.0, 0.80, 0.10), vec3(0.85, 0.42, 0.02), clamp(q.y * 2.0 + 0.5, 0.0, 1.0)) * (0.9 + 0.2 * points), rim(d, aa));
  } else if (species == 1) {                       // sunflower
    vec2 q = p * vec2(1.0, 1.10);
    float L = 0.45 + 0.78 * o;
    crown(q, 17.0, s * 6.0, L * 1.04, 0.15, 0.80, vec3(0.90, 0.36, 0.0), vec3(1.0, 0.66, 0.02), aa);
    crown(q, 16.0, s * 6.0 + 0.19, L * 0.90, 0.145, 0.80, vec3(1.0, 0.52, 0.0), vec3(1.0, 0.87, 0.14), aa);
    float r = length(q), R = 0.50;
    vec3 core = mix(vec3(0.16, 0.07, 0.04), vec3(0.46, 0.22, 0.06), smoothstep(0.1, 0.5, r));
    float spiral = sin(atan(q.y, q.x) * 13.0 + r * 30.0) * sin(atan(q.y, q.x) * 21.0 - r * 26.0);
    core *= 1.0 + 0.35 * spiral;
    core += rim(abs(r - R * 0.86) - 0.035, aa) * vec3(0.45, 0.27, 0.02);
    core *= 1.0 - q.y * 0.45;
    over(core, rim(r - R, aa));
  } else if (species == 2) {                       // tulip
    float openT = 0.20 + 0.34 * o;
    vec3 a = s < 0.33 ? vec3(0.95, 0.16, 0.36) : s < 0.66 ? vec3(0.98, 0.45, 0.10) : vec3(0.72, 0.20, 0.72);
    vec3 b = a * 0.55;
    for (int k = 0; k < 3; k++) {
      float side = k == 0 ? 0.0 : k == 1 ? -1.0 : 1.0;
      vec2 base = vec2(0.0, 0.35);
      vec2 r = spin(p - base, side * openT * (0.6 + 0.8 * o));
      float u = -r.y / (k == 0 ? 1.35 : 1.18);
      float w = 0.46 * pow(max(sin(clamp(u * 0.83 + 0.12, 0.0, 1.0) * 3.14159), 0.0), 0.8) * (u > 0.72 ? 1.0 - smoothstep(0.72, 1.0, u) * 0.75 : 1.0);
      float d = max(abs(r.x) - w, max(-u, u - 1.0));
      vec3 c = mix(b, a, smoothstep(0.0, 0.6, u)) * (k == 0 ? 0.72 : 0.95 + 0.25 * smoothstep(-w, w, r.x * side));
      c = mix(c, vec3(1.0, 0.82, 0.62), smoothstep(-0.09, 0.0, abs(r.x) - w) * 0.45 * smoothstep(0.3, 0.9, u));
      over(c, rim(d, aa));
    }
  } else if (species == 3) {                       // lavender: a spike of tiny buds
    float high = 0.9 + 1.6 * o;
    over(sepal, rim(max(abs(p.x - vQ.x * 0.05 * -p.y) - 0.07, max(p.y - 0.1, -p.y - high)), aa));
    for (int k = 0; k < 13; k++) {
      float t = float(k) / 12.0;
      float side = (k & 1) == 0 ? -1.0 : 1.0;
      vec2 c0 = vec2(side * 0.27 * (1.0 - t * 0.8) + vQ.x * 0.04 * t, -t * high);
      vec2 r = spin(p - c0, side * 0.6);
      float d = ellipse(r, vec2(0.19, 0.31) * (1.0 - t * 0.45));
      vec3 c = mix(vec3(0.42, 0.24, 0.72), vec3(0.76, 0.55, 0.98), t * 0.6 + 0.4 * fract(float(k) * 0.37 + s));
      c *= 1.0 - r.y * 0.8;
      over(c, rim(d, aa));
    }
  } else if (species == 4) {                       // poppy
    float L = 0.35 + 0.82 * o;
    vec2 q = p * vec2(1.0, 1.28) + vec2(0.0, 0.08);
    for (int k = 0; k < 5; k++) {
      float a = s * 6.0 + float(k) * 1.2566 * 2.0;
      vec2 r = spin(q, a);
      float d = ellipse(r - vec2(L * 0.52, 0.0), vec2(L * 0.54, L * 0.55)) + sin(atan(r.y, r.x - L * 0.3) * 11.0) * 0.012;
      float u = length(q) / L;
      vec3 c = mix(vec3(0.55, 0.0, 0.08), vec3(0.93, 0.09, 0.15), smoothstep(0.1, 0.55, u));
      c = mix(c, vec3(1.0, 0.36, 0.22), smoothstep(0.6, 1.05, u) * (k > 2 ? 0.85 : 0.45));
      c *= 0.9 + 0.18 * sin(atan(r.y, r.x) * 24.0) * u * 0.4 + 0.08 * float(k) / 4.0;
      c = mix(c, c * 0.62, smoothstep(-aa * 2.5, 0.0, d));
      over(c, rim(d, aa));
    }
    float r = length(q);
    over(vec3(0.09, 0.02, 0.09), rim(r - 0.26 * o, aa));
    float pt = step(0.45, sin(atan(q.y, q.x) * 16.0)) * rim(abs(r - 0.30 * o) - 0.055, aa);
    over(vec3(0.18, 0.05, 0.18), pt);
    over(vec3(0.56, 0.62, 0.30), rim(r - 0.10 * o, aa));
  } else {                                     // bellflower: hanging bells
    for (int k = 0; k < 3; k++) {
      float side = k == 0 ? -0.72 : k == 1 ? 0.72 : 0.02;
      vec2 top = vec2(side, k == 2 ? -0.55 : -0.12);
      // bell stalk
      vec2 a = vec2(0.0, -0.1), e = top - a; float h = clamp(dot(p - a, e) / dot(e, e), 0.0, 1.0);
      over(sepal, rim(length(p - a - e * h - vec2(0.0, -sin(h * 3.14) * 0.3)) - 0.05, aa));
      vec2 r = spin(p - top, sin(uT * 2.2 + float(k) * 2.0 + s * 9.0) * 0.14 - side * 0.25);
      float size = (0.35 + 0.65 * o) * (k == 2 ? 0.95 : 0.85);
      float u = r.y / (0.98 * size);
      float w = size * (0.27 * sqrt(clamp(u * 3.0, 0.0, 1.0)) + 0.24 * pow(clamp(u, 0.0, 1.0), 3.0) + 0.04);
      float cutout = 0.10 * size * abs(sin(r.x / max(size, 0.1) * 9.0));
      float d = max(abs(r.x) - w, max(-r.y, r.y - 0.98 * size + cutout));
      vec3 c = mix(vec3(0.20, 0.24, 0.78), vec3(0.50, 0.66, 1.0), clamp(u, 0.0, 1.0));
      c *= 1.0 - r.x / max(w, 0.05) * 0.22;
      c = mix(c, vec3(0.85, 0.9, 1.0), smoothstep(-0.07, 0.0, d) * 0.5);
      over(c, rim(d, aa));
      over(sepal * 1.2, rim(ellipse(r, vec2(0.15, 0.10)), aa));
    }
  }
}

// Flower on fire: petals fall, darken, glow only at the rim and crumble into ash.
void wilt(int species, float m, float s, float burn, float aa) {
  vec3 alive = species == 0 ? vec3(0.92, 0.88, 0.86) : species == 1 ? vec3(0.98, 0.66, 0.05) : species == 2 ? vec3(0.85, 0.22, 0.35) : species == 3 ? vec3(0.55, 0.36, 0.80) : species == 4 ? vec3(0.85, 0.08, 0.12) : vec3(0.35, 0.45, 0.90);
  float black = burn > 1.5 ? 1.0 : smoothstep(0.0, 0.5, m + 0.2);
  vec2 p = vP - vec2(0.0, 0.25 * m);
  if (species == 3) p.y += 0.6;
  for (int k = 0; k < 7; k++) {
    float h = fract(sin(float(k) * 57.3 + s * 40.0) * 437.5);
    float a = float(k) * 0.898 + s * 6.0;
    vec2 d = normalize(mix(vec2(cos(a), sin(a)), vec2(cos(a) * 0.45, 1.0), smoothstep(0.0, 0.7, m + h * 0.2)));
    float L = (0.95 - 0.40 * m) * (0.75 + 0.45 * h);
    vec2 r = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)));
    r.y += sin(r.x * 6.0 + h * 9.0) * 0.05 * (0.4 + m);        // wrinkled
    float dist = ellipse(r - vec2(L * 0.52, 0.0), vec2(L * 0.55, 0.17 * (1.0 - 0.45 * m)));
    float puncture = noise(vP * 6.5 + s * 13.0 + float(k));
    if (puncture < (m - 0.55) * 1.6) continue;                      // already turned to ash and fell
    vec3 c = mix(alive * 0.55, vec3(0.085, 0.060, 0.055) * (0.8 + 0.6 * h), black);
    c = mix(c, vec3(0.46, 0.43, 0.42), smoothstep(0.45, 0.85, m) * step(puncture, (m - 0.55) * 1.6 + 0.14));
    float ember = smoothstep(-0.055, 0.0, dist) * smoothstep(0.45, 0.75, noise(vP * 3.0 + vec2(uT * 0.9, s * 7.0))) * (1.0 - m);
    c = mix(c, vec3(1.0, 0.45, 0.06), ember);
    over(c, rim(dist, aa));
  }
  over(vec3(0.07, 0.045, 0.04), rim(length(p) - 0.22 * (1.0 - 0.6 * m), aa));
}

void main() {
  stack = vec4(0);
  int kind = int(vD.x), species = int(vD.y);
  float comp = vE.x, s = vD.w;
  float aa = 0.75 / uEsc;
  if (kind == 1) {
    float h = clamp(vP.y, 0.0, comp);
    float w = vE.y * 0.62;
    float d = length(vP - vec2(0.0, h)) - w;
    vec3 c = mix(vec3(0.13, 0.30, 0.13), vec3(0.45, 0.66, 0.24), smoothstep(-w, w, vP.x));
    if (species == 3) c = mix(c, vec3(0.42, 0.55, 0.45), 0.5);
    over(c, rim(d, aa));
  } else if (kind == 4) {
    float u = vP.y / comp;
    float width = comp * (species == 1 ? 0.34 : species == 2 ? 0.13 : species == 3 ? 0.11 : 0.24);
    float curve = sin(clamp(u, 0.0, 1.0) * 3.14159) * comp * 0.07 * (s - 0.5) * 2.0;
    float x = vP.x - curve;
    float w = width * pow(max(sin(clamp(u * 0.92 + 0.04, 0.0, 1.0) * 3.14159), 0.0), 0.9) * (1.15 - u * 0.4);
    float d = max(abs(x) - w, max(-vP.y, vP.y - comp));
    vec3 c = mix(vec3(0.12, 0.34, 0.14), vec3(0.42, 0.68, 0.20), u * 0.8 + s * 0.3);
    if (species == 3) c = mix(c, vec3(0.45, 0.60, 0.50), 0.55);
    c *= x > 0.0 ? 1.12 : 0.86;
    float vein = rim(abs(x) - 0.10, aa) + rim(abs(fract((vP.y - abs(x) * 0.9) / 2.6) - 0.5) * 2.6 - 0.12, aa) * 0.35;
    c += vein * vec3(0.10, 0.14, 0.03);
    over(c, rim(d, aa));
    over(vec3(0.2, 0.42, 0.16), rim(max(abs(x) - 0.22, max(-vP.y - 0.5, vP.y - comp * 0.2)), aa));
  } else if (kind == 6) {
    float a = aa / comp;
    vec2 p = vP * vec2(1.0, 3.3);                     // seen almost from the side
    float ang = atan(p.y, p.x);
    float cut = smoothstep(0.16, 0.20, abs(ang - 1.2 - s));
    vec3 c = mix(vec3(0.10, 0.34, 0.17), vec3(0.36, 0.63, 0.24), smoothstep(-1.0, 1.0, -p.x * 0.4 - p.y));
    c += 0.07 * sin(ang * 13.0) * length(p) - smoothstep(0.85, 1.0, length(p)) * vec3(0.04, 0.10, 0.03);
    over(c, rim(length(p) - 1.0, a * 3.0) * cut);
    if (species != 0 || s > 0.5) {                        // lotus flower
      vec2 f = vP - vec2(-0.15, -0.12);
      for (int k = 0; k < 7; k++) {
        int j = k < 4 ? k : k - 4;
        float turn = k < 4 ? (float(j) - 1.5) * 0.62 : (float(j) - 1.0) * 0.40;
        vec2 r = spin(f, turn);
        float L = k < 4 ? 0.62 : 0.50;
        float u = -r.y / L;
        float w = 0.13 * pow(max(sin(clamp(u * 0.9 + 0.07, 0.0, 1.0) * 3.14159), 0.0), 0.9);
        vec3 pc = mix(vec3(0.98, 0.93, 0.95), vec3(0.95, 0.36, 0.62), smoothstep(0.2, 1.0, u)) * (0.86 + 0.14 * float(k) / 6.0);
        over(pc, rim(max(abs(r.x) - w, max(-u, u - 1.0) * L), a));
      }
      over(vec3(1.0, 0.82, 0.2), rim(ellipse(f - vec2(0.0, -0.12), vec2(0.10, 0.07)), a));
    }
  } else if (kind == 3) {
    if (vE.z > 0.5) wilt(species, 1.0 - vD.z, s, vE.z, aa / comp);
    else flower(species, vD.z, s, aa / comp);
  } else {
    for (int k = 0; k < 6; k++) {
      float h = fract(sin(float(k) * 71.7 + s * 90.0) * 437.5);
      float alt = comp * (0.45 + 0.55 * h);
      float u = vP.y / alt;
      if (u > 1.0) continue;
      float x0 = (float(k) - 2.5) * 1.15 + (h - 0.5);
      float x = x0 + ((h - 0.5) * 5.0 + vQ.x * 1.2 + sin(uT * 2.3 + x0 + vQ.y * 0.2) * 0.35) * u * u;
      float w = 0.55 * (1.0 - max(u, 0.0)) + 0.05;
      vec3 c = mix(vec3(0.09, 0.24, 0.10), mix(vec3(0.34, 0.62, 0.16), vec3(0.70, 0.74, 0.24), h), u);
      over(c, rim(abs(vP.x - x) - w, aa) * step(-1.9, vP.y));
    }
  }
  if (stack.a < 0.004) discard;
  vec3 c = stack.rgb / stack.a;
  vec3 light = vLight;
  // Light petals stay visible at night, as if under moonlight.
  if (kind == 3) light = max(light, vec3(0.72, 0.76, 0.96));
  c *= light;
  float glow = kind == 3 ? max(0.0, 1.0 - dayOf(uHour)) * 0.12 : 0.0;
  if (kind == 3 && vE.z > 0.5) {
    c = stack.rgb / stack.a * max(vLight, vec3(0.8));
    glow = 0.0;
  } else if (vE.z > 1.5) {                 // charred: black, with a few points still glowing
    float v = noise(vP * 1.7 + vec2(vD.w * 20.0, uT * 0.35));
    float point = smoothstep(0.80, 0.90, v);
    c = mix(vec3(0.060, 0.042, 0.040) + stack.rgb / stack.a * 0.07, vec3(1.0, 0.38, 0.05), point);
    glow = point * 0.4;
  } else if (vE.z > 0.5) {                 // catching fire: darkens and reddens
    float v = noise(vP * 0.8 + vec2(0.0, uT * 3.0));
    c = mix(c * 0.45, vec3(0.75, 0.24, 0.03), smoothstep(0.45, 0.85, v));
    glow = 0.0;
  }
  color = vec4(c, stack.a);
  color.a = stack.a;
}
