uniform sampler2D uInk, uMatter, uWallAt;
uniform vec2 uGrid;      // columns, rows
uniform vec2 uVis;        // cells visible on screen
uniform vec2 uScreen;       // target pixels
uniform float uTime;
uniform int uMode;        // 0 free, 1 bonfire, 2 water, 3 wake, 4 kaleidoscope, 5 galaxy

// Cubic B-spline in 4 reads: hides the grid's little squares.
vec4 cubic(sampler2D t, vec2 uv) {
  vec2 p = uv * uGrid - 0.5, i = floor(p), f = p - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 s0 = w0 + w1, s1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / s0) / uGrid, b = (i + 1.5 + w3 / s1) / uGrid;
  return texture(t, vec2(a.x, a.y)) * s0.x * s0.y + texture(t, vec2(b.x, a.y)) * s1.x * s0.y
       + texture(t, vec2(a.x, b.y)) * s0.x * s1.y + texture(t, vec2(b.x, b.y)) * s1.x * s1.y;
}

float noise(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(noise(i), noise(i + vec2(1, 0)), f.x), mix(noise(i + vec2(0, 1)), noise(i + 1.0), f.x), f.y);
}
float dens(vec3 c) { return c.r + c.g + c.b; }

vec3 flame(float t) {
  vec3 c = vec3(0.55, 0.02, 0.0) * smoothstep(0.02, 0.35, t);
  c = mix(c, vec3(1.7, 0.32, 0.02), smoothstep(0.25, 0.8, t));
  c = mix(c, vec3(2.4, 1.25, 0.2), smoothstep(0.7, 1.4, t));
  c = mix(c, vec3(2.8, 2.4, 1.6), smoothstep(1.4, 2.4, t));
  return c;
}

void main() {
  vec2 p = v;
  if (uMode == 4) {
    // Kaleidoscope: folds the plane into 12 mirrored wedges around the center.
    vec2 q = (p - 0.5) * uVis;
    float r = length(q), a = atan(q.y, q.x) + uTime * 0.05;
    float s = 6.2831853 / 6.0;
    a = mod(a, s); if (a > s * 0.5) a = s - a;
    p = vec2(cos(a), sin(a)) * r / (uGrid - 2.0) + 0.5;
  }
  vec2 uv = (1.0 + p * uVis) / uGrid;
  vec4 d = cubic(uInk, uv);
  vec4 m = cubic(uMatter, uv);    // ice, water, oil, smoke
  vec2 px = 3.6 / uGrid;
  float e = dens(texture(uInk, uv - vec2(px.x, 0)).rgb), l = dens(texture(uInk, uv + vec2(px.x, 0)).rgb);
  float n = dens(texture(uInk, uv - vec2(0, px.y)).rgb), s = dens(texture(uInk, uv + vec2(0, px.y)).rgb);
  // Density becomes a soft relief: the ink gains volume and a wet shine.
  vec2 grad = vec2(l - e, s - n);
  vec3 nor = normalize(vec3(-grad * 0.5, 1.0));
  vec3 light = normalize(vec3(-0.55, -0.7, 0.6));
  float diff = dot(nor, light) - light.z;
  float species = pow(max(dot(nor, normalize(light + vec3(0, 0, 1))), 0.0), 14.0);
  float body = smoothstep(0.05, 0.9, dens(d.rgb));
  float heat = d.a;
  vec3 c;

  if (uMode == 2) {
    // Ink in water: light paper behind, and each pigment absorbs its share of the light.
    vec3 paper = mix(vec3(0.93, 0.905, 0.855), vec3(0.985, 0.97, 0.935), 1.0 - length((v - vec2(0.45, 0.35)) * vec2(1.1, 0.9)));
    paper -= 0.022 * soft(v * uGrid * 0.9) + 0.02 * soft(v * uGrid * 0.23);
    float conc = max(max(d.r, d.g), d.b);
    vec3 tone = d.rgb / (conc + 1e-4);
    float q = conc * (1.0 + 0.55 * clamp(length(grad) * 0.9, 0.0, 1.0));
    c = paper * exp(-pow(q, 0.8) * (1.12 - tone) * 3.8) * (1.0 + diff * 0.22 * body);
    c += species * body * 0.1;
  } else {
    vec3 base = d.rgb;
    float mx = max(max(base.r, base.g), base.b);
    base *= (1.0 - exp(-mx * 1.7)) / (mx + 1e-4);
    base = pow(base, vec3(1.15)) * (0.75 + 0.55 * smoothstep(0.0, 2.6, mx));
    c = base * (1.0 + diff * 1.1) + species * body * (0.2 + base) * 0.28;
    if (uMode == 4) c = c * 1.25 + base * clamp(length(grad) * 1.3, 0.0, 1.2);
    c += vec3(0.010, 0.012, 0.022) * (1.0 - 0.6 * length(v - 0.5));
  }

  // Flammable oil: dark amber with an iridescent sheen.
  if (m.b > 0.01) {
    float o = 1.0 - exp(-m.b * 3.5);
    vec3 iridescent = 0.5 + 0.5 * cos(6.2831 * (m.b * 0.9 + soft(v * uGrid * 0.06) + vec3(0.0, 0.33, 0.67)));
    vec3 oil = vec3(0.5, 0.29, 0.035) + iridescent * iridescent * 0.42 + species * 0.7;
    c = mix(c, uMode == 2 ? oil * 1.2 : oil, o * 0.88);
  }
  // Water: translucent blue, mirrored at the rim.
  if (m.g > 0.01) {
    float ae = texture(uMatter, uv - vec2(px.x, 0)).g, al = texture(uMatter, uv + vec2(px.x, 0)).g;
    float an = texture(uMatter, uv - vec2(0, px.y)).g, as_ = texture(uMatter, uv + vec2(0, px.y)).g;
    vec3 an3 = normalize(vec3(-(al - ae) * 1.8, -(as_ - an) * 1.8, 0.55));
    float a = smoothstep(0.02, 0.3, m.g);
    vec3 water = mix(vec3(0.16, 0.5, 0.85), vec3(0.02, 0.14, 0.45), smoothstep(0.3, 1.8, m.g)) + pow(max(dot(an3, normalize(vec3(-0.4, -0.7, 0.6))), 0.0), 18.0) * vec3(0.8, 0.95, 1.0);
    c = mix(c, water + c * 0.3, a * 0.82);
  }
  // Ice: a bluish mist that glitters.
  if (m.r > 0.01) {
    float g = smoothstep(0.02, 1.3, m.r);
    float crystal = pow(soft(v * uGrid * 0.8), 7.0);
    vec3 ice = vec3(0.14, 0.45, 0.78) * g * 0.75 + vec3(0.8, 0.95, 1.2) * (crystal * g * 1.8 + g * g * 0.3);
    c = uMode == 2 ? mix(c, vec3(0.55, 0.72, 0.85), g * 0.7) : c + ice;
  }
  // Smoke and steam: gray volume, lit from below by whatever is hot.
  if (m.a > 0.01) {
    float f = 1.0 - exp(-m.a * (uMode == 1 ? 3.0 : 1.0));
    float me = texture(uMatter, uv + px * 1.6).a, mo = texture(uMatter, uv - px * 1.6).a;
    float volume = clamp(0.5 + (m.a - me) * 0.9 - (m.a - mo) * 0.35, 0.0, 1.0);
    float shine = texture(uInk, uv + vec2(0.0, 14.0 / uGrid.y)).a + texture(uInk, uv + vec2(0.0, 30.0 / uGrid.y)).a;
    vec3 smoke = mix(vec3(0.07, 0.072, 0.085), vec3(0.36, 0.37, 0.42), volume) * (0.8 + 0.4 * soft(v * uGrid * 0.07 + vec2(0.0, uTime)));
    smoke += vec3(0.8, 0.24, 0.03) * min(shine, 1.2) * 0.35;
    if (uMode == 2) smoke = vec3(0.55, 0.54, 0.53) + volume * 0.2;
    c = mix(c, smoke, f * (uMode == 1 ? 0.75 : 0.82));
  }
  if (heat > 0.01) {
    float t = heat * (0.82 + 0.36 * soft(v * uGrid * 0.12 + vec2(0, uTime * 5.0)));
    c += flame(t) * (uMode == 1 ? smoothstep(0.08, 0.5, heat) : smoothstep(0.02, 0.2, heat));
    if (uMode == 2) c = mix(c, flame(t), smoothstep(0.1, 0.8, heat));
  }

  if (uMode == 5) {
    vec2 q = (v - 0.5) * vec2(uScreen.x / uScreen.y, 1.0);
    float r = length(q);
    // A radiating core, and a cold halo around the disc.
    c += vec3(1.5, 1.15, 0.75) * exp(-r * r * 900.0) + vec3(0.62, 0.4, 0.22) * exp(-r * 17.0) + vec3(0.03, 0.035, 0.08) * exp(-r * 3.0);
    float rays = exp(-abs(q.y) * 520.0) * exp(-abs(q.x) * 9.0) + exp(-abs(q.x) * 520.0) * exp(-abs(q.y) * 16.0);
    c += vec3(0.9, 0.85, 0.8) * rays * 0.35;
    // Stars: a few in the background, many being born inside the arms.
    for (int k = 0; k < 2; k++) {
      float side = k == 0 ? 7.0 : 17.0;
      vec2 gr = v * uScreen / side + float(k) * 37.0, i = floor(gr);
      float h = noise(i), birth = smoothstep(0.08, 0.9, dens(d.rgb));
      float limit = 0.992 - birth * (k == 0 ? 0.12 : 0.05);
      if (h > limit) {
        vec2 f = fract(gr) - 0.5 - (vec2(noise(i + 3.0), noise(i + 7.0)) - 0.5) * 0.6;
        float blink = 0.55 + 0.45 * sin(uTime * (1.0 + h * 3.0) + h * 900.0);
        vec3 tone = mix(vec3(0.6, 0.72, 1.2), vec3(1.2, 0.8, 0.9), noise(i + 11.0));
        float point = exp(-dot(f, f) * (k == 0 ? 45.0 : 90.0));
        float crossGlow = k == 1 ? (exp(-abs(f.x) * 34.0) * exp(-abs(f.y) * 6.0) + exp(-abs(f.y) * 34.0) * exp(-abs(f.x) * 6.0)) * birth : 0.0;
        c += tone * (point + crossGlow * 0.6) * blink * (0.35 + birth * 1.3);
      }
    }
  }

  // Walls: the distance to the edge gives a smooth outline and a lit bevel.
  if (uMode != 4) {
    float dist = cubic(uWallAt, uv).r;
    float aa = max(uVis.y / uScreen.y, 0.05);
    float wallAt = 1.0 - smoothstep(-aa, aa, dist);
    if (wallAt > 0.0) {
      vec2 o = 1.0 / uGrid;
      vec2 g = vec2(texture(uWallAt, uv + vec2(o.x, 0)).r - texture(uWallAt, uv - vec2(o.x, 0)).r,
                    texture(uWallAt, uv + vec2(0, o.y)).r - texture(uWallAt, uv - vec2(0, o.y)).r);
      g /= max(length(g), 1e-4);
      float bevel = 1.0 - smoothstep(0.0, 4.0, -dist);
      float glowRim = max(dot(g, vec2(-0.6, -0.8)), 0.0);
      vec3 near = texture(uInk, uv + g * 4.0 / uGrid).rgb;
      vec3 stone = vec3(0.052, 0.058, 0.078) + 0.012 * soft(v * uGrid * 0.35) + bevel * (glowRim * vec3(0.3, 0.34, 0.45) + min(near, vec3(1.5)) * 0.3);
      if (uMode == 1) stone = vec3(0.075, 0.034, 0.018) * (0.55 + soft(v * uGrid * vec2(0.1, 0.6))) + bevel * vec3(0.3, 0.11, 0.025) * (0.4 + glowRim)
        + vec3(0.7, 0.16, 0.01) * smoothstep(0.55, 0.95, soft(v * uGrid * 0.22 + uTime * 0.3)) * smoothstep(0.02, 0.6, heat);
      if (uMode == 2) stone = vec3(0.24, 0.23, 0.22) + bevel * glowRim * 0.35;
      c = mix(c, stone, wallAt);
    }
    // A thin shadow around it grounds the object in the scene.
    c *= 1.0 - (1.0 - wallAt) * 0.35 * (1.0 - smoothstep(0.0, 3.0, dist));
  }
  // The tunnel entrance fades into shadow: the ink nozzles are not visible.
  if (uMode == 3) c *= smoothstep(0.0, 0.04, v.x);
  color = vec4(c, 1.0);
}
