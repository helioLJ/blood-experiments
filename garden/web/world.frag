uniform highp usampler2D uCellId, uAux;
uniform sampler2D uLight, uField, uMoss;
uniform float uLevel;
uniform vec2 uGrid, uScreen, uOff;
uniform float uEsc, uT, uHour, uCloudy;
uniform vec3 uBrush;
out vec4 color;

// The stone frame exists in the simulation but is not shown (only the ground is).
int cellId(ivec2 p) { if (p.x < 1 || p.y < 1 || p.x >= int(uGrid.x) - 1) p = clamp(p, ivec2(1), ivec2(uGrid) - 2); p.y = min(p.y, int(uGrid.y) - 1); return int(texelFetch(uCellId, p, 0).r); }
int aux(ivec2 p) { p = clamp(p, ivec2(0), ivec2(uGrid) - 1); return int(texelFetch(uAux, p, 0).r); }
bool solid(int m) { return m == 1 || m == 2 || m == 3 || m == 9 || m == 10; }

// Which ground is nearby and how moist: looks at the 4 cells around (and a little below).
void ground(vec2 c, out int who, out float moist) {
  who = 0; moist = 0.0;
  for (int t = 0; t < 3 && who == 0; t++) {
    vec2 p = c + vec2(0.0, float(t) * 1.3) - 0.5; ivec2 i = ivec2(floor(p)); vec2 f = fract(p);
    float best = 0.0, sumU = 0.0, u = 0.0;
    for (int k = 0; k < 4; k++) {
      ivec2 d = ivec2(k & 1, k >> 1);
      float w = (d.x == 1 ? f.x : 1.0 - f.x) * (d.y == 1 ? f.y : 1.0 - f.y) + 0.001;
      int m = cellId(i + d);
      if (solid(m)) {
        if (w > best) { best = w; who = m; }
        if (m == 2 || m == 3) { u += w * float(aux(i + d)); sumU += w; }
      }
    }
    moist = sumU > 0.0 ? u / sumU / 255.0 : 0.0;
  }
}
vec2 field(vec2 q) { return texture(uField, q / uGrid).rg; }

float mountain(float x, float base, float amp, float freq, float s) {
  return base - amp * (fbm(vec2(x * freq + s, s)) - 0.25);
}

// Sky, sun and moon, clouds and distant hills. `q` in grid cells. Returns rgb and glow.
vec4 background(vec2 q) {
  float day = dayOf(uHour), gold = clamp(goldenOf(uHour), 0.0, 1.0);
  vec2 uv = q / uGrid;
  float high = clamp(uv.y / 0.74, 0.0, 1.0);
  vec3 top = mix(vec3(0.018, 0.022, 0.065), vec3(0.20, 0.42, 0.74), day);
  vec3 low = mix(vec3(0.085, 0.085, 0.185), vec3(0.72, 0.84, 0.92), day);
  top = mix(top, vec3(0.17, 0.13, 0.34), gold * 0.8);
  low = mix(low, vec3(0.99, 0.55, 0.36), gold);
  vec3 c = mix(top, low, pow(high, 1.7));
  c = mix(c, vec3(0.86, 0.22, 0.26), gold * 0.35 * exp(-pow((high - 0.72) / 0.2, 2.0)));
  float glow = 0.0;
  float aspect = uGrid.x / uGrid.y;
  // Stars
  float night = 1.0 - day;
  if (night > 0.02) {
    vec2 g = q / 5.0, id = floor(g);
    float h = hash(id);
    if (h > 0.86) {
      vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) * 0.7 + 0.15;
      float d = length(g - id - o) * 5.0;
      float blink = 0.65 + 0.35 * sin(uT * (1.0 + h * 3.0) + h * 40.0);
      float e = smoothstep(0.9 + (h - 0.86) * 4.0, 0.0, d) * blink * night * (1.0 - high * 0.8);
      c += e * vec3(0.85, 0.9, 1.0); glow += e * 0.7;
    }
    c += night * vec3(0.05, 0.035, 0.09) * smoothstep(0.45, 0.8, fbm(vec2(uv.x * 3.0 + uv.y * 4.0, uv.y * 9.0 - uv.x * 3.0)));
  }
  // Sun and moon
  float ts = (uHour - 5.5) / 14.0;
  if (ts > 0.0 && ts < 1.0) {
    vec2 s = vec2(mix(0.08, 0.92, ts), 0.68 - sin(ts * 3.14159) * 0.52);
    float d = length((uv - s) * vec2(aspect, 1.0));
    vec3 cs = mix(vec3(1.0, 0.95, 0.80), vec3(1.0, 0.62, 0.32), gold);
    c += cs * (exp(-d * 9.0) * 0.30 + exp(-d * 2.6) * 0.16 * (0.4 + gold));
    float disc = smoothstep(0.036, 0.033, d);
    c = mix(c, cs * 1.08, disc); glow += disc * 0.35;
  }
  float tl = mod(uHour - 19.0, 24.0) / 11.0;
  if (tl < 1.0) {
    vec2 s = vec2(mix(0.12, 0.88, tl), 0.52 - sin(tl * 3.14159) * 0.36);
    vec2 r = (uv - s) * vec2(aspect, 1.0);
    float d = length(r);
    float disc = smoothstep(0.030, 0.028, d) * smoothstep(0.026, 0.031, length(r - vec2(0.014, -0.008)));
    c += vec3(0.35, 0.45, 0.75) * exp(-d * 11.0) * 0.35 * night;
    c = mix(c, vec3(0.93, 0.95, 1.0), disc * night); glow += disc * night * 0.7;
  }
  // Clouds
  float n = fbm(vec2(uv.x * 4.0 * aspect * 0.7 + uT * 0.008, uv.y * 11.0));
  float clo = smoothstep(0.52, 0.80, n) * smoothstep(0.66, 0.3, uv.y) * smoothstep(0.0, 0.12, uv.y);
  vec3 cn = mix(vec3(0.11, 0.12, 0.22), vec3(1.0, 0.98, 0.97), day);
  cn = mix(cn, vec3(1.0, 0.64, 0.52), gold);
  c = mix(c, cn, clo * 0.6);
  // When it rains the sky closes in.
  float weight = smoothstep(0.25, 0.8, fbm(vec2(uv.x * 5.0 + uT * 0.02, uv.y * 7.0))) * smoothstep(0.75, 0.0, uv.y);
  c = mix(c, mix(vec3(0.05, 0.06, 0.11), vec3(0.42, 0.48, 0.58), day), uCloudy * (0.45 + 0.5 * weight));
  glow *= 1.0 - uCloudy * 0.85;
  // Three rows of hills, each one closer and darker.
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float crest = mountain(uv.x * aspect, 0.535 + fk * 0.082, 0.22 - fk * 0.04, 2.1 + fk * 1.3, 3.0 + fk * 11.0) * uGrid.y;
    // pine trees on the ridge
    float dx = fract(q.x / (7.0 - fk)) - 0.5, id = floor(q.x / (7.0 - fk));
    float pin = hash(vec2(id, fk)) > 0.45 ? max(0.0, 1.0 - abs(dx) * 2.4) * (3.0 + 9.0 * hash(vec2(id, fk + 5.0))) * step(0.5, fk) : 0.0;
    float m = smoothstep(-0.6, 0.6, q.y - crest + pin);
    vec3 near = mix(vec3(0.030, 0.040, 0.078), vec3(0.16, 0.34, 0.30), day);
    near = mix(near, vec3(0.24, 0.11, 0.20), gold * 0.85);
    vec3 air = mix(low, vec3(0.34, 0.40, 0.50) * (0.2 + 0.8 * day), uCloudy * 0.8);
    vec3 cm = mix(air, near, 0.38 + fk * 0.27);
    cm = mix(cm, low, smoothstep(0.0, 34.0, q.y - crest) * (0.42 - fk * 0.1));
    c = mix(c, cm, m); glow *= 1.0 - m;
  }
  return vec4(c, glow);
}

// How much fire (x) and smoke (y) there is at a point, softly blended.
vec2 gases(vec2 c) {
  vec2 p = c - 0.5; ivec2 i = ivec2(floor(p)); vec2 f = p - floor(p);
  vec2 r = vec2(0);
  for (int k = 0; k < 4; k++) {
    ivec2 d = ivec2(k & 1, k >> 1);
    float w = (d.x == 1 ? f.x : 1.0 - f.x) * (d.y == 1 ? f.y : 1.0 - f.y);
    int m = cellId(i + d);
    if (m == 7) r.x += w * clamp(0.45 + float(aux(i + d) % 128) / 60.0, 0.0, 1.2);
    if (m == 8) r.y += w * clamp(float(aux(i + d)) / 60.0, 0.0, 1.0);
  }
  return r;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y);
  vec2 q = (px - uOff) / uEsc;                 // position in grid cells
  float aa = 0.8 / uEsc;
  float day = dayOf(uHour);
  vec2 light = texture(uLight, q / uGrid).rg;
  vec3 amb = ambienceOf(uHour);
  vec3 hot = vec3(1.0, 0.42, 0.10) * pow(light.g, 0.8) * 2.4;

  vec4 f = background(q);
  vec3 c = f.rgb; float glow = f.a;
  c += hot * 0.32;

  ivec2 here = ivec2(floor(q));
  int m = cellId(here);
  vec2 crooked = vec2(noise(q * 0.45) - 0.5, noise(q * 0.45 + 9.0) - 0.5) * 1.3;
  float wave = sin(q.x * 0.21 + uT * 1.7) * 0.3 + sin(q.x * 0.53 - uT * 2.6) * 0.18;
  // Horizontal average: removes one-cell stair steps on gentle slopes.
  float cr = 0.0;
  for (int k = -2; k <= 2; k++) cr += field(q + crooked + vec2(float(k) * 1.7, 0.0)).r * 0.2;
  float soil = smoothstep(0.44, 0.56, cr);

  // ---- Water: the blurred field gives the smooth shape ----
  vec2 qa = q + vec2(0.0, wave);
  float ag0 = field(qa).g;
  float wet = smoothstep(0.36, 0.46, ag0);
  if (wet > 0.0 && soil < 1.0) {
    bool lake = q.y > uLevel - 5.0;
    float depth = 0.0;
    for (int k = 1; k <= 14; k++) {
      if (field(qa - vec2(0.0, float(k) * 2.0)).g < 0.42) break;
      depth += 2.0;
    }
    vec3 shallow = mix(vec3(0.07, 0.17, 0.36), vec3(0.16, 0.56, 0.80), day);
    vec3 deep = mix(vec3(0.015, 0.045, 0.12), vec3(0.03, 0.20, 0.40), day);
    vec3 ag = mix(shallow, deep, smoothstep(0.0, 26.0, depth));
    float opaque = 0.74;
    if (lake) {
      float sup = q.y - depth;
      vec2 mirror = vec2(q.x + sin(q.y * 1.3 + uT * 2.2) * 1.1 + sin(q.x * 0.11 + uT) * 0.8, sup - (q.y - sup) * 1.9 - 4.0);
      ag = mix(ag, background(mirror).rgb, 0.45 * exp(-depth / 24.0) + 0.06);
      float cau = pow(1.0 - abs(noise(q * vec2(0.19, 0.34) + vec2(uT * 0.35, uT * 0.12)) - noise(q * vec2(0.23, 0.3) - vec2(uT * 0.27, 0.0))), 9.0);
      ag += cau * vec3(0.20, 0.45, 0.55) * exp(-depth / 14.0) * (0.08 + day * 0.3);
      opaque = 0.92;
    }
    // running veins, so the water looks like it is moving
    ag += smoothstep(0.66, 0.92, noise(vec2(q.x * 0.35 + uT * 0.8, q.y * (lake ? 0.9 : 0.18) - uT * (lake ? 0.2 : 2.5)))) * vec3(0.16, 0.24, 0.34) * (0.3 + day * 0.7) * (lake ? exp(-depth / 10.0) : 0.55);
    // A light thread on the top edge and a soft outline on the sides.
    float above = field(qa - vec2(0.0, 1.3)).g;
    float line = (1.0 - smoothstep(0.30, 0.55, above)) * smoothstep(0.36, 0.50, ag0);
    float edge = 1.0 - smoothstep(0.46, 0.70, ag0);
    vec3 paler = mix(vec3(0.38, 0.50, 0.80), vec3(0.80, 0.96, 1.0), day);
    ag = mix(ag, paler, clamp(line * 0.75 + edge * 0.30, 0.0, 1.0));
    ag += hot * 0.35;
    glow = mix(glow, line * 0.16, wet);
    c = mix(c, ag, wet * mix(opaque, 0.95, line));
  }

  // Rain: each loose drop in the air leaves a streak above it.
  if (m == 0) {
    for (int k = 1; k <= 6; k++) {
      ivec2 d = here + ivec2(0, k);
      if (cellId(d) == 4 && cellId(d + ivec2(0, 1)) == 0 && field(vec2(d) + 0.5).g < 0.40) {
        float fx = fract(q.x) - 0.5;
        float a = exp(-fx * fx * 26.0) * (1.0 - (float(k) - fract(q.y)) / 7.0);
        c = mix(c, mix(vec3(0.40, 0.55, 0.90), vec3(0.72, 0.90, 1.0), day), a * 0.45);
        break;
      }
    }
  }

  // ---- Soil, stone, compost, ash, charcoal ----
  if (soil > 0.0) {
    int who; float u;
    ground(q + crooked, who, u);
    float grain = hash(floor(q * 1.6));
    float blots = fbm(q * 0.075);
    float layer = fbm(vec2(q.x * 0.018, q.y * 0.09 + fbm(q * 0.03) * 3.0));
    vec3 b;
    if (who == 1) {
      vec2 g = q / 6.5, i = floor(g); float d1 = 9.0, d2 = 9.0, id = 0.0; vec2 dir = vec2(0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 n = i + vec2(x, y), o = n + vec2(hash(n), hash(n + 31.7));
        float d = length(g - o);
        if (d < d1) { d2 = d1; d1 = d; id = hash(n + 5.0); dir = g - o; } else if (d < d2) d2 = d;
      }
      b = mix(vec3(0.30, 0.30, 0.37), vec3(0.50, 0.47, 0.50), id);
      b *= 0.72 + 0.35 * smoothstep(0.0, 0.25, d2 - d1);
      b += dot(dir, vec2(-0.6, -0.8)) * 0.17 + (grain - 0.5) * 0.09;
    } else if (who == 10) {
      float slit = smoothstep(0.62, 0.86, noise(q * 0.8 + vec2(0.0, uT * 0.6)));
      b = vec3(0.09, 0.07, 0.07) * (0.7 + 0.6 * grain) + slit * vec3(2.6, 0.75, 0.08);
      glow = max(glow, slit * soil * 0.7);
    } else if (who == 9) {
      b = mix(vec3(0.34, 0.33, 0.35), vec3(0.66, 0.63, 0.62), grain);
    } else {
      b = mix(vec3(0.33, 0.175, 0.115), vec3(0.62, 0.36, 0.19), smoothstep(0.3, 0.72, layer));
      b = mix(b, vec3(0.26, 0.12, 0.14), smoothstep(0.55, 0.75, blots));
      if (who == 3) b = mix(b, vec3(0.19, 0.10, 0.07), 0.65) + step(0.93, hash(floor(q * 0.9))) * vec3(0.22, 0.13, 0.03);
      b *= 0.82 + 0.36 * grain;
      // pebbles
      vec2 g = q / 8.0, i = floor(g);
      if (hash(i + 2.0) > 0.62) {
        vec2 o = i + 0.25 + 0.5 * vec2(hash(i), hash(i + 9.0));
        vec2 r = (g - o) * vec2(1.0, 1.5);
        float d = length(r);
        float radius = 0.10 + 0.14 * hash(i + 4.0);
        float p = smoothstep(radius, radius - 0.03, d);
        b = mix(b, vec3(0.62, 0.47, 0.38) * (0.8 + dot(r, vec2(-1.5, -2.5))), p * 0.8);
      }
      b *= 1.0 - smoothstep(0.12, 0.62, u) * 0.45;       // wet soil darkens
      b += step(0.985, hash(floor(q * 1.6) + 4.0)) * u * 0.35;
    }
    // Top edge: catches the sky light; soil settled for a while grows moss.
    float sky1 = 1.0 - smoothstep(0.3, 0.6, field(q + crooked - vec2(0.0, 1.8)).r);
    float near = 1.0 - smoothstep(0.25, 0.65, field(q + crooked - vec2(0.0, 3.6 + 3.0 * noise(q * vec2(0.4, 0.1)))).r);
    if (who == 2 || who == 3) {
      float old = max(texture(uMoss, (q + crooked) / uGrid).r, texture(uMoss, (q + crooked + vec2(0.0, 2.2)) / uGrid).r);
      vec3 moss = mix(vec3(0.17, 0.34, 0.11), vec3(0.47, 0.66, 0.17), noise(q * 0.9));
      b = mix(b, moss, clamp(near * smoothstep(0.08, 0.6, old) * 0.95, 0.0, 1.0));
    }
    float sky = 0.46 + 0.54 * pow(light.r, 1.3);
    float backgroundY = smoothstep(0.70, 1.02, q.y / uGrid.y);
    vec3 lit = b * (amb * sky * (1.0 - 0.35 * backgroundY) + hot);
    lit += sky1 * mix(vec3(0.16, 0.22, 0.45), vec3(0.45, 0.34, 0.16), day) * (0.3 + goldenOf(uHour) * 0.5);
    c = mix(c, lit, soil); glow *= 1.0 - soil * (who == 10 ? 0.0 : 1.0);
  } else {
    c *= 1.0 - smoothstep(0.15, 0.5, cr) * 0.25;
  }

  // ---- Whatever is loose: drops, grains, seeds, charcoal ----
  for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
    ivec2 p = here + ivec2(dx, dy);
    int k = cellId(p);
    if (k == 0 || k == 6 || k == 7 || k == 8) continue;
    if (k == 10 && cellId(p + ivec2(0, 1)) == 0) continue;   // burning twig: the plant already draws it
    vec2 center = vec2(p) + 0.5;
    vec2 r = q - center;
    if (k == 5) {
      r *= vec2(1.25, 0.85);
      r += vec2(r.y, -r.x) * (hash(vec2(p.x, 0.0)) - 0.5);
      float d = smoothstep(1.05, 0.75, length(r));
      vec3 cs = mix(vec3(1.0, 0.86, 0.46), vec3(0.55, 0.28, 0.08), clamp(r.x * 0.7 + r.y * 0.5 + 0.4, 0.0, 1.0));
      c = mix(c, cs * (amb * 0.8 + hot + 0.15), d);
    } else if (k == 4) {
      if (field(center).g > 0.40) continue;       // already part of the smooth water
      float d = smoothstep(1.0, 0.35, length(r * vec2(2.0, 0.55)));
      vec3 cg = mix(vec3(0.30, 0.46, 0.80), vec3(0.62, 0.86, 1.0), day) + smoothstep(0.45, 0.0, length(r + vec2(0.1, 0.4))) * 0.3;
      c = mix(c, cg + hot * 0.3, d * 0.62);
    } else {
      if (field(center).r > 0.46) continue;       // settled ground
      r += (vec2(hash(center), hash(center + 7.0)) - 0.5) * 0.5;
      float d = smoothstep(0.90, 0.60, length(r));
      vec3 cg = k == 9 ? vec3(0.55, 0.53, 0.53) : k == 1 ? vec3(0.46, 0.44, 0.48) : k == 10 ? vec3(0.08, 0.05, 0.05) : vec3(0.56, 0.31, 0.17);
      cg *= (0.75 + 0.5 * hash(vec2(p.x * 7, 3))) * (1.0 - r.y * 0.3);
      vec3 lit = cg * (amb + hot);
      if (k == 10) { float ember = step(0.6, hash(vec2(p) + floor(uT * 3.0))); lit += ember * vec3(0.9, 0.3, 0.03); glow = max(glow, d * ember * 0.7); }
      c = mix(c, lit, d);
    }
  }

  // ---- Smoke and fire ----
  vec2 w = vec2(noise(q * 0.16 + vec2(0.0, uT * 1.4)) - 0.5, noise(q * 0.16 + vec2(7.0, uT * 1.9)) - 0.5);
  // Only what is near fire or smoke pays for this.
  float smo = 0.0;
  for (int k = 0; k < 5; k++) {
    vec2 d = k == 0 ? vec2(0) : vec2((k & 1) == 0 ? 2.2 : -2.2, k < 3 ? 2.2 : -2.2);
    smo += gases(q + d + w * 7.0).y;
  }
  smo = clamp(smo / 2.6, 0.0, 1.0) * (0.5 + 0.7 * fbm(q * 0.14 + vec2(0.0, uT * 0.9)));
  c = mix(c, mix(vec3(0.16, 0.15, 0.20), vec3(0.40, 0.37, 0.39), day) + hot * 0.5, clamp(smo * 0.85, 0.0, 0.5));
  glow *= 1.0 - smo;
  // Brush circle
  if (uBrush.z > 0.0) {
    float d = abs(length(q - uBrush.xy) - uBrush.z) * uEsc;
    c = mix(c, vec3(1.0), smoothstep(1.8, 0.4, d) * 0.6);
  }
  color = vec4(c, clamp(glow, 0.0, 1.0));
}
