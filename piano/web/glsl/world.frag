#version 300 es
// Each piece has its own world, always behind the notes and reacting to the music:
// 0 Fur Elise (candles and petals), 1 Moonlight (moon over water), 2 Pathetique (clouds),
// 3 Presto (storm), 4 free play (aurora).
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec2 size;
uniform float keyboardY, t, pps, clock, c0, width;
uniform float worldA, worldB, blend;
uniform float energy, flash, radius, seedVal;
uniform vec3 colorFlash;
uniform vec4 waves[10]; // x on screen, age (s), force

float luck(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(luck(i), luck(i + vec2(1, 0)), f.x), mix(luck(i + vec2(0, 1)), luck(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}

// ---------- Moonlight ----------
// Gradient noise: without the blocky grid of value noise.
vec2 tilt(vec2 i) { float a = luck(i) * 6.2831; return vec2(cos(a), sin(a)); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 0.5 + 0.7 * mix(mix(dot(tilt(i), f), dot(tilt(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
                         mix(dot(tilt(i + vec2(0, 1)), f - vec2(0, 1)), dot(tilt(i + 1.0), f - 1.0), u.x), u.y);
}
float ease(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * soft(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
  return s + 0.016;
}

/// One layer of craters: adds the slope of the relief to `g` and returns the brightening of the rims.
float craters(vec2 q, float scale, float chance, inout vec2 g) {
  vec2 x = q * scale, i = floor(x);
  float bright = 0.0;
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
    vec2 c = i + vec2(a, b);
    if (luck(c + 17.0) > chance) continue;
    vec2 d = x - c - vec2(luck(c + 3.1), luck(c + 8.7));
    float radiusC = 0.16 + 0.3 * pow(luck(c + 5.3), 2.0);
    float r = length(d) / radiusC;
    if (r > 1.9) continue;
    float rim = exp(-pow((r - 1.0) * 4.0, 2.0));
    // derivative of the profile: deep basin inside, raised ring at the edge
    float dh = (r < 1.0 ? 1.1 * r : 0.0) - rim * (r - 1.0) * 9.0;
    g += d / max(length(d), 0.001) * dh * (0.35 + 0.4 * luck(c + 1.9));
    bright += rim * 0.05 + step(0.9, luck(c + 12.0)) * exp(-r * r * 0.8) * 0.16;
  }
  return bright;
}

vec3 surface(vec2 q) {
  float z = sqrt(max(1.0 - dot(q, q), 0.0));
  vec2 s = q / (0.55 + 0.45 * z); // shapes tighten near the edge, as on a sphere
  vec2 twist = vec2(ease(s * 2.3 + 1.0), ease(s * 2.3 + 9.0)) - 0.5;
  vec2 m = s + twist * 0.55;
  // Seas: large, smooth, irregular blots, gathered at the top left.
  float sea = 0.0;
  sea = max(sea, 1.0 - smoothstep(0.20, 0.40, length((m - vec2(-0.38, -0.34)) * vec2(1.0, 1.15))));
  sea = max(sea, 1.0 - smoothstep(0.14, 0.30, length(m - vec2(0.10, -0.42))));
  sea = max(sea, 1.0 - smoothstep(0.12, 0.28, length(m - vec2(0.34, -0.12))));
  sea = max(sea, 0.8 * (1.0 - smoothstep(0.12, 0.34, length((m - vec2(-0.60, 0.10)) * vec2(1.3, 0.8)))));
  sea = max(sea, 0.9 * (1.0 - smoothstep(0.06, 0.20, length(m - vec2(0.63, -0.30)))));
  sea = max(sea, 0.7 * (1.0 - smoothstep(0.08, 0.26, length(m - vec2(-0.12, 0.16)))));
  float grain = ease(s * 9.0);
  float albedo = mix(0.74, 0.34 + 0.10 * ease(s * 4.0 + 3.0), sea * 0.92) + (grain - 0.5) * 0.16;
  vec2 g = vec2(0.0);
  albedo += craters(s + twist * 0.04, 4.0, 0.55, g) * (1.0 - sea * 0.7);
  albedo += craters(s + 3.7, 9.0, 0.6, g) * (1.0 - sea * 0.6);
  albedo += 0.5 * craters(s + 9.2, 19.0, 0.6, g);
  // The big rayed crater at the bottom.
  vec2 t = s - vec2(0.08, 0.62);
  float d = length(t);
  float ang = atan(t.y, t.x);
  albedo += 0.22 * exp(-d * d / 0.0022) + 0.10 * smoothstep(0.55, 0.85, soft(vec2(ang * 7.0, 1.0))) * exp(-d * 2.6);
  g *= 1.0 - sea * 0.6;
  // Soft side light coming from the left.
  vec3 n = normalize(vec3(q - g * 0.42 * z, z));
  float light = max(dot(n, normalize(vec3(-0.62, -0.22, 0.75))), 0.0);
  return vec3(0.78, 0.80, 0.84) * albedo * (0.16 + 1.02 * pow(light, 0.75));
}

vec3 skyMoonlight(vec2 p, float h, bool water) {
  float s = p.y / h;
  vec3 c = mix(vec3(0.0015, 0.0035, 0.011), vec3(0.012, 0.030, 0.064), smoothstep(0.0, 0.7, s));
  vec2 id = floor(p / 23.0);
  float a = luck(id);
  if (a > 0.93) {
    vec2 q = (fract(p / 23.0) - 0.5 - (vec2(luck(id + 3.0), luck(id + 9.0)) - 0.5) * 0.7) * 23.0;
    c += vec3(0.30, 0.36, 0.48) * smoothstep(1.4, 0.0, length(q)) * (0.45 + 0.55 * sin(clock * (0.6 + a) + a * 60.0));
  }
  float R = min(h * 0.15, size.x * 0.14);
  vec2 moon = vec2(size.x * 0.77, h * 0.34);
  float d = length(p - moon);
  float disc = smoothstep(R + 0.8, R - 0.8, d);
  if (disc > 0.0) c = mix(c, water ? vec3(0.4, 0.43, 0.48) : surface((p - moon) / R), disc);
  // Layered halo and a faint ring of ice.
  float outside = max(d - R, 0.0) / R;
  c += (vec3(0.16, 0.23, 0.40) * exp(-outside / 0.22) + vec3(0.07, 0.11, 0.22) * exp(-outside / 0.9)) * (1.0 - disc) * (0.6 + 0.7 * energy);
  c += vec3(0.04, 0.065, 0.13) * exp(-outside / 2.8) * (1.0 - disc);
  c += vec3(0.016, 0.024, 0.042) * exp(-pow((d / R - 2.15) * 5.0, 2.0));
  // A veil of thin cloud passing in front.
  vec2 v = vec2(p.x / (h * 0.62) - clock * 0.016, p.y / (h * 0.085));
  float n = ease(v + vec2(ease(v * 0.7) * 1.4, 0.0));
  float cloud = smoothstep(0.50, 0.80, n) * exp(-pow((s - 0.40) * 3.6, 2.0));
  vec3 colorCloud = vec3(0.022, 0.036, 0.068) + vec3(0.20, 0.25, 0.38) * exp(-d / (R * 1.7));
  c = mix(c, colorCloud, cloud * 0.62);
  return c;
}

vec3 moonlight(vec2 p, float h) {
  float hor = h * 0.68;
  float x = p.x / size.x;
  float ridge = hor - h * (0.035 + 0.11 * ease(vec2(x * 4.2, 3.0)) * smoothstep(0.62, 0.15, abs(x - 0.18) * 1.6) + 0.02 * ease(vec2(x * 17.0, 8.0)));
  vec3 air = vec3(0.0);
  if (p.y < hor + 1.5) {
    air = skyMoonlight(p, h, false);
    vec3 pile = vec3(0.0025, 0.006, 0.014) + vec3(0.012, 0.022, 0.042) * smoothstep(ridge + 34.0, ridge, p.y);
    air = mix(air, pile, smoothstep(ridge - 1.3, ridge + 1.3, p.y));
    float mist = ease(vec2(p.x / 240.0 - clock * 0.04, p.y / 46.0));
    air += vec3(0.030, 0.048, 0.085) * smoothstep(h * 0.13, 0.0, abs(hor - p.y)) * smoothstep(0.25, 0.8, mist);
    if (p.y < hor - 1.5) return air;
  }
  // Dark water: mirrors the sky, trembling, with the moon's silver path.
  float background = max(p.y - hor, 0.0) / (h - hor);
  float wave = sin(p.y * 0.34 - clock * 1.6 + 6.0 * noise(vec2(p.x / 90.0, p.y / 20.0))) * (1.5 + 9.0 * background);
  float ring = 0.0;
  for (int i = 0; i < 10; i++) {
    if (waves[i].z <= 0.0) continue;
    vec2 q = vec2(p.x - waves[i].x, (p.y - (hor + (h - hor) * 0.62)) * 3.4);
    float r = length(q) - waves[i].y * 170.0;
    float v = sin(r * 0.19) * exp(-r * r / 500.0) * exp(-waves[i].y * 2.6) * waves[i].z * 0.6;
    ring += v;
  }
  vec2 m = vec2(p.x + wave + ring * 14.0, hor - (p.y - hor) * 0.95 + ring * 8.0);
  vec3 c = skyMoonlight(m, h, true) * vec3(0.38, 0.45, 0.60);
  // The reflected disc gets lost in the ripples instead of becoming a second object.
  c = min(c, vec3(0.045, 0.065, 0.11));
  float band = exp(-pow((p.x - size.x * 0.77 + wave * 3.0) / (30.0 + 120.0 * background), 2.0));
  float glow = smoothstep(0.55, 0.85, noise(vec2(p.x / 26.0 + clock * 0.5, p.y / 3.2 - clock * 1.3)));
  c += vec3(0.34, 0.42, 0.56) * band * glow * (0.55 + 0.6 * energy);
  c += vec3(0.10, 0.16, 0.30) * max(ring, 0.0) * 0.8;
  c += vec3(0.020, 0.034, 0.062) * smoothstep(0.12, 0.0, background);
  // Seamless horizon: the last line of air dissolves into the water.
  return p.y < hor + 1.5 ? mix(air, c, smoothstep(hor - 1.5, hor + 1.5, p.y)) : c;
}

// ---------- Fur Elise ----------
vec4 sail(vec2 p, vec2 pe, float alt, float phase) {
  float width = alt * 0.2;
  vec2 q = p - pe;
  vec3 c = vec3(0.0); float a = 0.0;
  // Wax
  float top = -alt + 3.0 * noise(vec2(q.x * 0.12, phase));
  if (abs(q.x) < width && q.y < 0.0 && q.y > top) {
    float x = q.x / width;
    float hot = exp((top - q.y) / (alt * 0.28));
    c = vec3(0.055, 0.034, 0.022) * (1.0 - x * x * 0.8) + vec3(0.42, 0.17, 0.035) * hot * (1.0 - x * x * 0.5);
    c += vec3(0.22, 0.10, 0.025) * smoothstep(5.0, 0.0, q.y - top) * (1.0 - x * x * 0.6);
    c += vec3(0.08, 0.04, 0.015) * smoothstep(0.55, 0.8, noise(vec2(q.x * 0.22 + phase, q.y * 0.018))) * hot;
    a = 1.0;
  }
  // Flame: a trembling drop, taller when the music swells.
  float tremor = noise(vec2(clock * 7.0 + phase, q.y * 0.05)) - 0.5;
  float hc = alt * (0.36 + 0.16 * energy + 0.06 * tremor);
  vec2 f = q - vec2(0.0, top - 8.0);
  float rise = clamp(-f.y / hc, 0.0, 1.0);
  f.x += tremor * 9.0 * rise * rise;
  float lf = width * 0.55 * sqrt(max(rise * (1.0 - rise), 0.0)) * (1.6 - rise);
  float inside = smoothstep(lf + 2.0, lf - 3.0, abs(f.x)) * step(f.y, 5.0) * step(-hc, f.y);
  vec3 fire = mix(vec3(0.9, 0.55, 0.20), vec3(0.75, 0.20, 0.03), rise) + vec3(0.25, 0.22, 0.14) * exp(-length(f * vec2(2.6, 1.0) + vec2(0.0, hc * 0.22)) / (hc * 0.16));
  c = mix(c, fire, inside);
  a = max(a, inside);
  float d = length((p - vec2(pe.x, pe.y - alt - hc * 0.4)) * vec2(1.0, 0.85));
  float blink = 0.9 + 0.1 * noise(vec2(clock * 9.0, phase));
  c += (vec3(0.17, 0.065, 0.012) * exp(-d / (alt * 0.55)) + vec3(0.055, 0.022, 0.006) * exp(-d / (alt * 2.0))) * blink * (0.8 + 0.6 * energy);
  return vec4(c, a);
}

float petals(vec2 p, float cell, float vel, float phase) {
  p.y -= clock * vel;
  p.x += sin(p.y / (cell * 1.7) + phase) * cell * 0.35 + clock * vel * 0.25;
  vec2 id = floor(p / cell);
  float a = luck(id + phase);
  if (a < 0.7) return 0.0;
  vec2 q = fract(p / cell) - 0.5 - (vec2(luck(id + 2.0), luck(id + 5.0)) - 0.5) * 0.5;
  q *= cell;
  float turn = clock * (a - 0.85) * 5.0 + a * 30.0;
  q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * q;
  float turnInto = 0.35 + 0.65 * abs(sin(clock * (0.6 + a) + a * 9.0));
  float r = cell * (0.045 + 0.04 * luck(id + 7.0));
  q.x /= turnInto;
  float tip = clamp(q.y / (r * 1.7), -1.0, 1.0);
  float d = max(abs(q.x + tip * tip * r * 0.35) - r * 0.85 * (1.0 - tip * tip) * (1.0 - 0.25 * tip), abs(q.y) - r * 1.7);
  return smoothstep(1.6, -0.6, d) * (0.55 + 0.45 * smoothstep(-r, r, q.y));
}

vec3 elise(vec2 p, float h) {
  float s = p.y / h;
  vec3 c = mix(vec3(0.010, 0.005, 0.006), vec3(0.040, 0.014, 0.008), s * s);
  c += vec3(0.024, 0.008, 0.003) * fbm(p / 210.0 + vec2(0.0, clock * 0.015)) * s;
  // Blurred lights in the distance.
  for (int i = 0; i < 16; i++) {
    float f = float(i);
    vec2 q = vec2(fract(luck(vec2(f, 1.0)) + sin(clock * 0.03 + f) * 0.02) * size.x, h * (0.15 + 0.6 * luck(vec2(f, 2.0))) + sin(clock * 0.11 + f * 2.0) * 14.0);
    float r = 8.0 + 30.0 * luck(vec2(f, 3.0));
    float d = length(p - q);
    c += vec3(0.030, 0.014, 0.004) * (smoothstep(r, r - 3.0, d) * 0.55 + smoothstep(r, r - 2.0, d) * smoothstep(r - 6.0, r - 1.0, d)) * (0.6 + 0.4 * sin(clock * 0.5 + f));
  }
  float alt = min(h * 0.19, size.x * 0.12);
  vec4 v = sail(p, vec2(size.x * 0.065, h - 4.0), alt * 1.25, 1.0); c = c * (1.0 - v.a) + v.rgb;
  v = sail(p, vec2(size.x * 0.118, h - 4.0), alt * 0.8, 4.0); c = c * (1.0 - v.a) + v.rgb;
  v = sail(p, vec2(size.x * 0.93, h - 4.0), alt * 1.05, 8.0); c = c * (1.0 - v.a) + v.rgb;
  c += vec3(0.20, 0.045, 0.055) * petals(p, 150.0, 22.0, 1.0);
  c += vec3(0.36, 0.11, 0.11) * petals(p, 250.0, 40.0, 5.0);
  return c;
}

// ---------- Pathetique ----------
vec3 pathetique(vec2 p, float h) {
  float s = p.y / h;
  vec2 q = vec2(p.x / (h * 0.9), p.y / (h * 0.55));
  vec2 w = vec2(fbm(q * 1.3 + vec2(clock * 0.03, 0.0)), fbm(q * 1.3 + vec2(5.2, -clock * 0.022)));
  float n = fbm(q * 1.7 + w * 2.2 + vec2(clock * 0.045, 0.0));
  float n2 = fbm(q * 1.7 + w * 2.2 + vec2(clock * 0.045, -0.16));
  float mass = smoothstep(0.34, 0.74, n);
  float rim = clamp((n - n2) * 4.5, 0.0, 1.0);          // face lit from below
  // Tears between the clouds where light passes; they breathe with the music.
  float tear = 1.0 - smoothstep(0.30, 0.56, n);
  float focus = exp(-pow((p.x / size.x - 0.5 - 0.18 * sin(clock * 0.07)) * 2.2, 2.0) - pow((s - 0.46) * 2.4, 2.0));
  vec3 c = mix(vec3(0.030, 0.020, 0.048), vec3(0.006, 0.004, 0.012), mass);
  c += mix(vec3(0.12, 0.046, 0.074), vec3(0.20, 0.11, 0.10), focus) * tear * (0.22 + 0.78 * focus) * (0.65 + 0.7 * energy);
  c += vec3(0.16, 0.050, 0.060) * rim * (0.45 + s * s * 1.1 + focus * 0.7) * (0.7 + 0.8 * energy);
  c += vec3(0.085, 0.016, 0.022) * pow(s, 4.0) * (1.0 - mass * 0.7);
  c += colorFlash * flash * (0.040 + 0.24 * rim + 0.09 * (1.0 - mass)) * (0.4 + 0.6 * s);
  // Shafts of light coming down between the clouds.
  vec2 r = p - vec2(size.x * 0.5, -h * 0.35);
  float ang = atan(r.x, r.y);
  float beam = smoothstep(0.45, 0.85, noise(vec2(ang * 13.0 + clock * 0.08, 0.3))) * exp(-abs(ang) * 1.6);
  c += vec3(0.060, 0.042, 0.055) * beam * (1.0 - mass) * (0.2 + 1.3 * energy) * smoothstep(1.0, 0.2, s);
  return c;
}

// ---------- Presto ----------
float current(vec2 p, float h, float seed, float end) {
  float y = p.y / h;
  if (y > end) return 0.0;
  float x0 = size.x * (0.12 + 0.76 * luck(vec2(seed, 1.0)));
  float x = x0 + (fbm(vec2(y * 5.0, seed * 7.0)) - 0.5) * h * 0.5 + (noise(vec2(y * 34.0, seed)) - 0.5) * 22.0;
  float d = abs(p.x - x);
  float tune = 1.0 - y / end * 0.7;
  return (exp(-d / 1.6) * 1.1 + exp(-d / 14.0) * 0.22 + exp(-d / 90.0) * 0.05) * tune;
}

vec3 presto(vec2 p, float h) {
  float s = p.y / h;
  vec2 q = vec2(p.x / (h * 0.8) - clock * 0.09, p.y / (h * 0.34));
  vec2 w = vec2(fbm(q * 1.4), fbm(q * 1.4 + vec2(3.1, clock * 0.05)));
  float n = fbm(q * 1.5 + w * 2.0);
  float mass = smoothstep(0.32, 0.76, n);
  vec3 c = mix(vec3(0.010, 0.020, 0.036), vec3(0.002, 0.003, 0.009), mass);
  c += vec3(0.030, 0.045, 0.075) * smoothstep(0.55, 0.8, fbm(q * 3.0 + w * 2.5)) * mass * smoothstep(0.9, 0.1, s);
  // Lightning: the whole sky lights up and a bolt comes down.
  c += vec3(0.16, 0.22, 0.38) * radius * (0.05 + 0.5 * mass * smoothstep(0.85, 0.0, s) * n);
  if (radius > 0.03) {
    float l = current(p, h, seedVal, 0.82) + 0.5 * current(p + vec2(h * 0.07, 0.0), h, seedVal + 0.37, 0.45);
    c += vec3(0.55, 0.66, 1.0) * l * radius * (0.65 + 0.35 * noise(vec2(clock * 45.0, 0.0)));
  }
  // Slanted rain.
  for (int i = 0; i < 2; i++) {
    float f = float(i);
    vec2 r = vec2(p.x + p.y * 0.23, p.y) / vec2(7.0 + f * 5.0, 90.0 + f * 40.0);
    float col = floor(r.x);
    float y = fract(r.y - clock * (7.0 - f * 2.0) + luck(vec2(col, f)) * 9.0);
    c += vec3(0.020, 0.030, 0.048) * (0.55 + 0.45 * noise(vec2(p.x / 260.0 + clock * 0.6, p.y / 300.0))) * step(0.87, luck(vec2(col, 5.0 + f))) * smoothstep(0.65, 1.0, y) * smoothstep(0.5, 0.1, abs(fract(r.x) - 0.5) * (1.0 + f)) * (1.0 + radius * 2.0);
  }
  // Cliffs, with embers rising from them.
  float ridge = h * (0.93 - 0.12 * fbm(vec2(p.x / 190.0, 2.0)) * smoothstep(0.1, 0.45, abs(p.x / size.x - 0.5)));
  if (p.y > ridge) c = vec3(0.0015, 0.0018, 0.004) + vec3(0.05, 0.07, 0.12) * radius * smoothstep(ridge + 12.0, ridge, p.y);
  for (int i = 0; i < 2; i++) {
    float cellId = 62.0 + float(i) * 40.0;
    vec2 r = p + vec2(sin(p.y / 60.0 + clock + float(i)) * 16.0, clock * (46.0 + 26.0 * float(i)));
    vec2 id = floor(r / cellId);
    float a = luck(id + float(i) * 11.0);
    if (a < 0.86) continue;
    vec2 d = (fract(r / cellId) - 0.5 - (vec2(luck(id + 1.0), a) - 0.9) * 0.5) * cellId;
    float life = smoothstep(0.3, 1.0, s) * (0.5 + 0.5 * sin(clock * 5.0 + a * 90.0));
    c += vec3(0.75, 0.19, 0.025) * smoothstep(2.6, 0.0, length(d)) * life * (0.35 + energy);
  }
  c += vec3(0.075, 0.016, 0.004) * pow(s, 6.0) * (0.3 + energy);
  return c;
}

// ---------- free play ----------
vec3 aurora(vec2 p, float h) {
  float s = p.y / h;
  vec3 c = mix(vec3(0.003, 0.005, 0.012), vec3(0.010, 0.022, 0.030), s);
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float x = p.x / size.x * (2.0 + f) + f * 3.0;
    float center = h * (0.3 + 0.13 * f) + (fbm(vec2(x + clock * 0.04, f)) - 0.5) * h * 0.45;
    float d = p.y - center;
    float curtain = 0.45 + 0.8 * noise(vec2(p.x / 17.0 + f * 9.0, clock * 0.35));
    c += mix(vec3(0.004, 0.05, 0.035), vec3(0.018, 0.012, 0.055), f / 2.0) * exp(-abs(d) / (d < 0.0 ? h * 0.14 : h * 0.025)) * curtain * (0.55 + energy);
  }
  return c;
}

vec3 world(float which, vec2 p, float h) {
  if (which < 0.5) return elise(p, h);
  if (which < 1.5) return moonlight(p, h);
  if (which < 2.5) return pathetique(p, h);
  if (which < 3.5) return presto(p, h);
  return aurora(p, h);
}

void main() {
  vec2 p = vec2(uv.x * size.x, (1.0 - uv.y) * size.y);
  float h = keyboardY - 6.0;
  vec3 c = world(worldB, p, h);
  if (blend < 1.0) c = mix(world(worldA, p, h), c, smoothstep(0.0, 1.0, blend));
  // Strong chords light up the horizon.
  c += colorFlash * flash * 0.085 * pow(clamp(p.y / h, 0.0, 1.0), 2.0) * exp(-pow((uv.x - 0.5) * 1.7, 2.0));
  // Discreet guides: a line before each C and a time mark moving down.
  float white = (c0 + uv.x * (size.x / width)) * 52.0;
  float oit = mod(white - 2.0, 7.0);
  float dC = min(oit, 7.0 - oit) * width / 52.0;
  c += vec3(0.010, 0.010, 0.016) * smoothstep(1.2, 0.0, dC);
  float m = (keyboardY - p.y) / pps + t;
  c += vec3(0.004, 0.004, 0.007) * smoothstep(1.4 / pps, 0.0, abs(fract(m + 0.5) - 0.5));
  color = vec4(c, 1.0);
}
