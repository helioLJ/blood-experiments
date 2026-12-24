// Every GPU program. Two looks come from the same scene:
// "Reef" writes color; "Blood" writes three inks (red, bone and glow) that the
// last pass turns into dots.
const cab = `#version 300 es
precision highp float;
precision highp int;
`
const common = `
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uTime, uNight, uBlood;
uniform sampler2D uCaustic;
const vec3 SUN = normalize(vec3(0.28, 1.0, 0.32));
const float HEIGHT = 14.0;
const vec3 LIGHT = normalize(vec3(-0.55, 0.65, 0.52));   // the engraving light of the Blood look

// Randomness per grid point, in integers: the same on any GPU, without seams.
float h31(vec3 p) {
  uvec3 q = uvec3(ivec3(floor(p + 0.5)));
  uint n = q.x * 1597334677u ^ q.y * 3812015801u ^ q.z * 2798796415u;
  n = (n ^ (n >> 16u)) * 2246822519u;
  return float(n >> 8u) / 16777216.0;
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return noise(p) * 0.55 + noise(p * 2.3) * 0.3 + noise(p * 5.1) * 0.15; }

// The net of light the surface casts on everything.
float caustic(vec3 p) {
  vec2 q = p.xz + SUN.xz / SUN.y * (HEIGHT - p.y);
  float a = texture(uCaustic, q * 0.085 + vec2(uTime * 0.011, uTime * 0.004)).r;
  float b = texture(uCaustic, q * 0.063 - vec2(uTime * 0.007, uTime * 0.012) + 0.37).r;
  return (min(a, b) * 1.7 + a * b * 0.7) * mix(1.0, 0.12, uNight);
}
vec3 waterColor(vec3 d) {
  float y = d.y;
  vec3 day = mix(vec3(0.001, 0.016, 0.050), vec3(0.002, 0.075, 0.175), smoothstep(-0.5, 0.05, y));
  day = mix(day, vec3(0.012, 0.22, 0.40), smoothstep(0.02, 0.55, y));
  day += vec3(0.05, 0.12, 0.12) * pow(max(dot(d, normalize(vec3(0.25, 0.55, -0.8))), 0.0), 8.0);
  vec3 night = mix(vec3(0.0015, 0.004, 0.016), vec3(0.004, 0.018, 0.055), smoothstep(-0.3, 0.5, y));
  return mix(day, night, uNight);
}
// Water haze: red dies first.
vec4 mist(vec3 color, vec3 pos) {
  vec3 v = pos - uCam; float d = length(v);
  vec3 t = exp(-max(d - 23.0, 0.0) * vec3(0.060, 0.038, 0.030) - d * vec3(0.005, 0.0015, 0.0005));
  return vec4(color * t + waterColor(v / d) * (1.0 - t), d);
}
// Output in the Blood look: x = red, y = bone, z = pure glow.
vec4 ink(float red, float bone, float glow, vec3 pos) {
  float d = length(pos - uCam);
  float fade = exp(-max(d - 26.0, 0.0) * 0.05);
  return vec4(red * fade, bone * fade, glow * fade, d);
}
`

const openFS = `
// Dissolves, in a dot pattern, whatever is against the lens or in front of the followed fish.
uniform vec4 uTarget;   // position and size of the followed fish (size 0: nobody)
void open(vec3 p, float save) {
  vec3 d = p - uCam;
  float dist = length(d), k = smoothstep(1.4, 3.6, dist);
  if (uTarget.w > 0.0 && save < 0.5) {
    vec3 t = uTarget.xyz - uCam; float L = length(t); vec3 tn = t / L;
    float ao = dot(d, tn), outside = length(d - tn * ao), radius = uTarget.w * max(ao / L, 0.25) * 1.25 + 0.25;
    if (ao < L + (save < -0.5 ? uTarget.w * 0.35 : -uTarget.w * 0.7)) k *= smoothstep(radius * 0.5, radius * 1.4, outside);
  }
  k = smoothstep(0.3, 0.7, k);     // short dither band: nothing stays half ghost
  if (k < 0.999 && k <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
}
`

export const screenVS = cab + `
out vec2 vUv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`

export const causticFS = cab + `
in vec2 vUv; out vec4 color; uniform float uTime;
vec2 h(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
void main() {
  const float N = 6.0;
  vec2 p = vUv * N;
  p += 0.28 * sin(vec2(p.y, p.x) * 6.28318 / N * 2.0 + uTime * 0.9) + 0.12 * sin(vec2(p.y, p.x) * 6.28318 / N * 5.0 - uTime * 1.3);
  vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = h(mod(i + g, N));
    o = 0.5 + 0.42 * sin(uTime * 0.8 + 6.2831 * o);
    float d = length(g + o - f);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  color = vec4(vec3(pow(1.0 - clamp(b - a, 0.0, 1.0), 6.0)), 1.0);
}`

// ---------------------------------------------------------------- water background
export const backgroundFS = cab + common + `
in vec2 vUv; out vec4 color;
uniform vec3 uDir, uRight, uUp;
void main() {
  vec3 d = normalize(uDir + uRight * (vUv.x * 2.0 - 1.0) + uUp * (vUv.y * 2.0 - 1.0));
  if (uBlood > 0.5) {
    // A sky of dots, like the engravings on the Blood site.
    vec3 q = d * 130.0; vec3 c = floor(q);
    float e = step(0.988, h31(c)) * smoothstep(0.55, 0.25, length(fract(q) - 0.5));
    color = vec4(0.0, e * (0.2 + 0.7 * h31(c + 3.0)), 0.0, 200.0);
  } else color = vec4(waterColor(d), 200.0);
}`

// ---------------------------------------------------------------- surface
export const surfaceVS = cab + common + `
layout(location = 0) in vec3 aPos; out vec3 vPos;
void main() { vPos = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`
export const surfaceFS = cab + common + `
in vec3 vPos; out vec4 color;
void main() {
  vec2 p = vPos.xz; vec2 g = vec2(0.0);
  vec2 dirs[5] = vec2[](vec2(1.0, 0.3), vec2(-0.4, 1.0), vec2(0.7, -0.7), vec2(-0.9, -0.35), vec2(0.2, 0.95));
  float k = 0.55, amp = 0.19;
  for (int i = 0; i < 5; i++) {
    vec2 d = normalize(dirs[i]);
    g += d * cos(dot(p, d) * k + uTime * sqrt(k) * 1.9 + float(i)) * amp;
    k *= 1.63; amp *= 0.78;
  }
  g += (vec2(noise(vec3(p * 0.9, uTime * 0.6)), noise(vec3(p * 0.9 + 9.0, uTime * 0.6))) - 0.5) * 0.35;
  vec3 n = normalize(vec3(-g.x, -1.0, -g.y));
  vec3 v = normalize(vPos - uCam);
  float c = max(dot(-v, n), 0.0);
  float pane = smoothstep(0.12, 0.62, c);
  float d = length(vPos - uCam);
  float far = exp(-max(d - 24.0, 0.0) * 0.05);
  vec3 r = refract(v, n, 1.0); // approximate direction of the sky
  float sun = pow(max(dot(normalize(vPos - uCam + vec3(g.x, 0.0, g.y) * 18.0), normalize(vec3(0.1, 0.45, -0.89))), 0.0), 40.0);
  float thread = pow(clamp(1.0 - abs(g.x * 1.9 + g.y * 1.4), 0.0, 1.0), 5.0);
  if (uBlood > 0.5) {
    float f = thread * far * smoothstep(0.05, 0.6, c + 0.15);
    color = vec4(0.0, (pow(f, 3.5) * 0.08 + sun * 0.22) * far, sun * pow(thread, 4.0) * 0.6, d);
    return;
  }
  vec3 mirror = waterColor(reflect(v, n) * vec3(1.0, 0.4, 1.0)) * 0.9;
  vec3 sky = mix(vec3(0.07, 0.45, 0.66), vec3(0.01, 0.04, 0.12), uNight);
  vec3 cr = mix(mirror, sky, pane * 0.75);
  cr += mix(vec3(0.25, 0.62, 0.66), vec3(0.05, 0.12, 0.3), uNight) * thread * 0.45;
  cr += mix(vec3(2.2, 2.2, 1.7), vec3(0.25, 0.35, 0.6), uNight) * sun * (0.3 + thread);
  vec3 background = waterColor(v);
  color = vec4(mix(background, cr, far), d);
}`

// ---------------------------------------------------------------- sand and rocks
export const solidVS = cab + common + `
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor;
layout(location = 4) in vec4 iA; layout(location = 5) in vec4 iB;
out vec3 vPos, vNor, vObj;
void main() {
  float c = cos(iB.x), s = sin(iB.x);
  mat3 R = mat3(c, 0, -s, 0, 1, 0, s, 0, c);
  vec3 p = iA.xyz + R * aPos * iA.w;
  vPos = p; vObj = aPos * iA.w + iB.y * 7.0; vNor = R * aNor;
  gl_Position = uVP * vec4(p, 1.0);
}`
export const sandVS = cab + common + `
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor;
out vec3 vPos, vNor, vObj;
void main() { vPos = aPos; vObj = aPos; vNor = aNor; gl_Position = uVP * vec4(aPos, 1.0); }`

export const sandFS = cab + common + `
in vec3 vPos, vNor, vObj; out vec4 color;
uniform vec4 uShadow[14];
float waves(vec2 p) {
  float w = noise(vec3(p * 0.16, 0.0)) * 7.0 + noise(vec3(p * 0.45, 3.0)) * 2.0;
  float s = sin(p.y * 2.7 + p.x * 0.55 + w);
  return s * 0.7 + 0.3 * s * s;
}
void main() {
  vec2 p = vPos.xz;
  float e = 0.05, h = waves(p);
  vec2 g = vec2(waves(p + vec2(e, 0)) - h, waves(p + vec2(0, e)) - h) / e;
  float dist = length(vPos - uCam);
  float thin = 1.0 - smoothstep(25.0, 60.0, dist);
  vec3 n = normalize(vNor + vec3(-g.x, 0.0, -g.y) * 0.13 * thin);
  float shadow = 1.0;
  for (int i = 0; i < 14; i++) {
    float d = length(p - uShadow[i].xz) / uShadow[i].w;
    shadow *= mix(0.32, 1.0, smoothstep(0.65, 1.55, d));
  }
  float light = max(dot(n, SUN), 0.0);
  float c = caustic(vPos);
  float grain = h31(floor(vec3(p * 22.0, 1.0)));
  if (uBlood > 0.5) {
    // Sand: only the pools of light, wide and calm. The rest is black to spare.
    float bone = smoothstep(0.55, 1.5, c) * 0.13 * shadow + smoothstep(0.75, 1.0, h) * 0.025;
    float near = 1.0 - smoothstep(20.0, 40.0, dist);
    color = ink(0.0, bone * near * mix(1.0, 0.45, uNight), 0.0, vPos);
    return;
  }
  vec3 base = mix(vec3(0.25, 0.16, 0.085), vec3(0.48, 0.36, 0.20), noise(vec3(p * 0.35, 1.0)));
  base *= 0.82 + 0.3 * grain + 0.1 * h;
  base = mix(base, vec3(0.30, 0.20, 0.22), smoothstep(0.62, 0.8, fbm(vec3(p * 0.27, 5.0))) * 0.6);
  vec3 amb = mix(vec3(0.16, 0.30, 0.42), vec3(0.015, 0.035, 0.10), uNight);
  vec3 sun = mix(vec3(1.0, 0.98, 0.86), vec3(0.06, 0.11, 0.25), uNight);
  vec3 cr = base * (amb * shadow + sun * light * (0.55 + 1.7 * c) * shadow);
  // Grains that sparkle by day; plankton that lights up at night.
  cr += sun * step(0.993, grain) * c * 1.2;
  cr += vec3(0.05, 0.9, 0.8) * uNight * step(0.9965, grain) * (0.5 + 0.5 * sin(uTime * 2.0 + grain * 900.0));
  color = mist(cr, vPos);
}`

export const rockFS = cab + common + openFS + `
in vec3 vPos, vNor, vObj; out vec4 color;
void main() {
  open(vPos, 0.0);
  vec3 q = vObj * 1.7;
  float e = 0.12, b = fbm(q * 2.0);
  vec3 gr = vec3(fbm(q * 2.0 + vec3(e, 0, 0)) - b, fbm(q * 2.0 + vec3(0, e, 0)) - b, fbm(q * 2.0 + vec3(0, 0, e)) - b) / e;
  vec3 n = normalize(vNor - gr * 0.5);
  float light = max(dot(n, SUN), 0.0), up = n.y * 0.5 + 0.5;
  float c = caustic(vPos) * smoothstep(-0.1, 0.7, n.y);
  float ao = smoothstep(-0.1, 1.4, vPos.y) * (0.35 + 0.65 * up);
  vec3 v = normalize(uCam - vPos);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  if (uBlood > 0.5) {
    float shape = pow(max(dot(n, LIGHT), 0.0), 1.8);
    float bone = shape * ao * (0.55 + 0.45 * b) * 0.62;
    color = ink(0.0, max(bone, 0.0) * mix(1.0, 0.4, uNight), 0.0, vPos);
    return;
  }
  vec3 base = mix(vec3(0.10, 0.085, 0.09), vec3(0.23, 0.17, 0.15), b);
  float m1 = smoothstep(0.50, 0.62, fbm(q * 0.8 + 3.0)), m2 = smoothstep(0.55, 0.66, fbm(q * 1.1 + 11.0)), m3 = smoothstep(0.58, 0.68, fbm(q * 1.5 + 23.0));
  base = mix(base, vec3(0.42, 0.10, 0.34), m1);                       // coralline algae
  base = mix(base, vec3(0.16, 0.30, 0.07), m2 * smoothstep(0.2, 0.8, n.y));
  base = mix(base, vec3(0.72, 0.24, 0.07), m3 * 0.85);
  base *= 0.75 + 0.5 * h31(floor(vObj * 14.0));
  vec3 amb = mix(vec3(0.07, 0.19, 0.33), vec3(0.01, 0.025, 0.08), uNight);
  vec3 sun = mix(vec3(1.1, 1.05, 0.9), vec3(0.05, 0.10, 0.24), uNight);
  vec3 cr = base * (amb * (0.4 + up) * 1.6 + sun * light * (0.9 + 2.2 * c)) * ao;
  cr += vec3(0.04, 0.22, 0.30) * rim * up * mix(1.0, 0.25, uNight);
  float paint = step(0.975, h31(floor(vObj * 9.0))) * m1;
  cr += vec3(0.9, 0.1, 0.8) * paint * uNight * (0.8 + 0.5 * sin(uTime * 1.7 + vPos.x));
  color = mist(cr, vPos);
}`

// ---------------------------------------------------------------- living reef
export const plantVS = cab + common + `
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor; layout(location = 2) in vec2 aUv; layout(location = 3) in float aPart;
layout(location = 4) in vec4 iA; layout(location = 5) in vec4 iB;
out vec3 vPos, vNor, vObj; out vec2 vUv; flat out float vPart, vHue, vKind;
void main() {
  float c = cos(iB.y), s = sin(iB.y);
  mat3 R = mat3(c, 0, -s, 0, 1, 0, s, 0, c);
  vec3 p = R * aPos * iA.w;
  float h = max(aUv.y, 0.0);
  float kind = iB.z;
  float amp = kind < 0.5 ? 0.55 : kind < 1.5 ? 0.025 : kind < 2.5 ? 0.0 : kind < 3.5 ? 0.12 : kind < 4.5 ? 0.04 : 0.30;
  float phase = uTime * (kind > 4.5 ? 1.7 : 1.1) + iA.x * 0.6 + iA.z * 0.9 + h * 2.2 + (kind > 4.5 ? aPos.x * 7.0 + aPos.z * 5.0 : aPos.y);
  p.x += (sin(phase) + 0.35 * sin(phase * 2.3 + aPos.z * 3.0)) * amp * h * h * iA.w;
  p.z += cos(phase * 0.8) * amp * 0.6 * h * h * iA.w;
  p += iA.xyz;
  vPos = p; vNor = R * aNor; vUv = aUv; vPart = aPart; vHue = iB.x; vKind = kind; vObj = aPos;
  gl_Position = uVP * vec4(p, 1.0);
}`
export const plantFS = cab + common + openFS + `
in vec3 vPos, vNor, vObj; in vec2 vUv; flat in float vPart, vHue, vKind; out vec4 color;
void main() {
  open(vPos, -1.0);
  vec3 v = normalize(uCam - vPos);
  vec3 n = normalize(vNor); if (dot(n, v) < 0.0) n = -n;
  float h = clamp(vUv.y, 0.0, 1.0);
  int kind = int(vKind + 0.5);
  float light = max(dot(n, SUN) * 0.65 + 0.35, 0.0);
  float against = pow(max(dot(-v, normalize(vec3(0.2, 0.7, -0.7))), 0.0), 2.0);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
  float c = caustic(vPos);
  int k = int(vHue * 5.999);
  vec3 pal[6] = vec3[](vec3(0.85, 0.07, 0.22), vec3(0.95, 0.28, 0.02), vec3(0.45, 0.08, 0.68), vec3(0.95, 0.62, 0.05), vec3(0.02, 0.45, 0.50), vec3(0.92, 0.15, 0.48));
  vec3 base = pal[k];
  float tip = vPart > 1.5 && vPart < 2.5 ? 1.0 : 0.0;
  float groove = 0.0;
  if (kind == 2) { groove = abs(sin(fbm(vObj * 3.2) * 38.0)); }
  if (kind == 0) base = mix(vec3(0.02, 0.10, 0.045), vec3(0.24, 0.45, 0.06), h * h) * (0.7 + 0.6 * vHue);
  if (kind == 0 && vHue > 0.8) base = mix(vec3(0.10, 0.02, 0.04), vec3(0.55, 0.12, 0.08), h);
  if (kind == 2) base *= 0.25 + 0.95 * groove;
  if (kind == 4) base *= 0.55 + 0.6 * noise(vObj * 16.0);
  if (kind == 5) base = mix(vec3(0.10, 0.16, 0.07), mix(vec3(0.14, 0.45, 0.16), vec3(0.62, 0.10, 0.36), step(0.5, vHue)), h);
  if (tip > 0.5) base = kind == 5 ? mix(vec3(0.55, 0.95, 0.35), vec3(1.0, 0.35, 0.65), step(0.5, vHue)) : mix(base, vec3(1.0, 0.75, 0.6), 0.45);
  if (uBlood > 0.5) {
    // The reef is scenery: dim bone, so the fish stand out.
    float shape = pow(max(dot(n, LIGHT), 0.0), 1.6) * 0.8 + rim * 0.2;
    float redInk = 0.0, bone = 0.0;
    if (kind == 0) { bone = smoothstep(0.2, 0.0, abs(vUv.x - 0.5)) * 0.16 + shape * 0.2 * (0.4 + h) + smoothstep(0.3, 0.5, abs(vUv.x - 0.5)) * 0.14; }
    else if (kind == 1 || kind == 3) { bone = shape * (0.1 + h * 0.28) + tip * 0.3; }
    else if (kind == 2) { bone = shape * groove * 0.45; }
    else if (kind == 4) { bone = shape * 0.32; }
    else { bone = shape * h * 0.15; redInk = tip * 0.4; }
    float pulse = 0.6 + 0.4 * sin(uTime * 2.0 + vPos.x * 2.0);
    color = ink(redInk + uNight * tip * pulse * 0.7, bone * mix(1.0, 0.35, uNight), 0.0, vPos);
    return;
  }
  vec3 amb = mix(vec3(0.10, 0.24, 0.38), vec3(0.012, 0.03, 0.09), uNight);
  vec3 sun = mix(vec3(1.15, 1.08, 0.9), vec3(0.05, 0.10, 0.22), uNight);
  float ao = 0.22 + 0.68 * smoothstep(0.0, 0.55, h + (kind == 2 ? 0.6 : 0.0) + (kind == 4 ? 0.3 : 0.0));
  vec3 cr = base * (amb * 1.5 + sun * light * (0.8 + 1.5 * c * max(n.y, 0.0))) * ao;
  cr += base * against * (kind == 0 ? 1.6 : 0.7) * sun * h;      // light going through the leaves
  cr += vec3(0.08, 0.35, 0.45) * rim * 0.6 * mix(1.0, 0.3, uNight);
  float pulse = 0.65 + 0.35 * sin(uTime * 1.8 + vPos.x * 1.7 + h * 4.0);
  vec3 glow = kind == 0 ? vec3(0.02, 0.5, 0.25) * smoothstep(0.75, 1.0, h) : kind == 5 ? vec3(0.1, 1.0, 0.75) * h * h : base.brg;
  float where = kind == 0 || kind == 5 ? 1.0 : tip + rim * 0.25 + (kind == 2 ? groove * groove * 0.25 : 0.0);
  cr += glow * where * uNight * pulse * 1.3;
  color = mist(cr, vPos);
}`

// ---------------------------------------------------------------- fish
export const fishVS = cab + common + `
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor; layout(location = 2) in vec2 aUv; layout(location = 3) in float aPart;
// The fish's 16 numbers, exactly as Blood wrote them.
layout(location = 4) in vec4 i0; layout(location = 5) in vec4 i1; layout(location = 6) in vec4 i2; layout(location = 7) in vec4 i3;
out vec3 vPos, vNor, vObj; out vec2 vUv; flat out float vPart, vSpecies, vSeed, vFright, vSel, vSize;
out float vFold;
uniform float uFollowed;
void main() {
  vec3 center = i0.xyz, vel = vec3(i0.w, i1.xy);
  float phase = i1.z, species = i1.w, size = i2.x, turn = i2.y, strain = i3.z, seed = i3.x;
  vec3 p = aPos, n = aNor;
  float s = clamp(0.5 - p.x, 0.0, 1.8);
  int e = int(species + 0.5);
  vFold = 0.0;
  if (e == 7) {
    float env = abs(p.z);
    float strike = phase * 0.62 - env * 2.1 + p.x * 1.1;
    float wing = pow(env, 1.5);
    p.y += sin(strike) * wing * 0.46;
    p.y += sin(phase * 0.62 - s * 3.5) * 0.035 * max(s - 0.6, 0.0);
    n.z -= cos(strike) * sqrt(env) * 0.65 * sign(p.z) * n.y;
    n = normalize(n);
    vFold = cos(strike) * env;
  } else {
    float amp = (0.035 + 0.085 * strain) * (e == 6 ? 0.7 : e == 2 || e == 4 ? 0.65 : 1.0);
    float k = e == 6 ? 5.5 : 4.4;
    float curve = turn * 0.075;
    float z = amp * s * s * sin(phase - s * k) + amp * 0.18 * sin(phase) + curve * s * s;
    float tilt = -(amp * (2.0 * s * sin(phase - s * k) - k * s * s * cos(phase - s * k)) + 2.0 * curve * s);
    if (aPart == 3.0 || aPart == 4.0) {       // pectoral paddling
      float side = aPart == 3.0 ? 1.0 : -1.0;
      float paddle = sin(phase * 0.9 + side * 1.3) * (e == 6 ? 0.05 : 0.45) * aUv.y;
      z += side * paddle * 0.09;
      p.x += paddle * 0.035;
    }
    if (aPart == 1.0) {                        // fabric: two waves running to the tip
      float loose = e == 5 ? 0.13 : e == 4 ? 0.075 : e == 6 ? 0.004 : 0.028;
      float v2 = aUv.y * aUv.y;
      float o1 = phase * 0.7 - aUv.y * 4.2 - p.x * 6.0, o2 = phase * 1.25 - aUv.y * 7.0 - p.x * 15.0 - aUv.x * 1.7;
      z += v2 * (sin(o1) + 0.4 * sin(o2)) * loose;
      vFold = aUv.y * (cos(o1) + 0.6 * cos(o2)) * min(loose * 12.0, 1.0);
      if (e == 5) p.y += v2 * sin(phase * 0.4 - aUv.y * 3.0 + p.x * 4.0) * 0.07 - v2 * 0.05;
    }
    p.z += z;
    n = normalize(n + vec3(-tilt * n.z, 0.0, tilt * n.x));
  }
  vec3 f = normalize(vel);
  vec3 r = normalize(cross(f, vec3(0.0, 1.0, 0.0)));
  vec3 u = cross(r, f);
  float roll = clamp(turn * (e == 7 ? 0.35 : 0.22), -0.55, 0.55);
  // The manta tilts a little to show its wing pattern to the viewer.
  vec3 r2 = r * cos(roll) - u * sin(roll), u2 = u * cos(roll) + r * sin(roll);
  if (e == 7) {   // the manta always shows some of its back, so it reads as a manta
    vec3 pc = normalize(uCam - center); pc -= f * dot(pc, f);
    u2 = normalize(u + pc * 1.15 + u * 0.15); r2 = cross(f, u2);
  }
  mat3 M = mat3(f, u2, r2);
  vec3 w = center + M * p * size;
  vPos = w; vNor = M * n; vObj = aPos; vUv = aUv; vPart = aPart; vSpecies = species; vSeed = seed; vFright = i2.z; vSize = size;
  vSel = abs(float(gl_InstanceID) - uFollowed) < 0.5 ? 1.0 : 0.0;
  gl_Position = uVP * vec4(w, 1.0);
}`

export const fishFS = cab + common + openFS + `
in vec3 vPos, vNor, vObj; in vec2 vUv; flat in float vPart, vSpecies, vSeed, vFright, vSel; in float vFold; flat in float vSize; out vec4 color;

// Band with an edge smoothed by pixel size: no jaggies up close or far away.
float band(float x, float c, float w) { float a = fwidth(x) * 0.8 + 1e-5; return 1.0 - smoothstep(w * 0.82 - a, w * 0.82 + a, abs(x - c)); }
vec3 gamut(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }

void main() {
  open(vPos, vSel);
  int e = int(vSpecies + 0.5);
  float u = 0.5 - vObj.x, y = vObj.y;
  vec3 v = normalize(uCam - vPos);
  vec3 n = normalize(vNor); if (!gl_FrontFacing && vPart == 1.0) n = -n;
  if (dot(n, v) < 0.0 && (vPart == 1.0 || vPart >= 3.0)) n = -n;
  bool swim = vPart == 1.0 || vPart > 2.5;
  if (vPart == 0.0 && e < 6) n = normalize(n + vec3(0.0, clamp(y * 6.0, -1.0, 1.0) * 0.85, 0.0));
  float kindBody = vPart == 0.0 ? 1.0 : 0.0;

  vec3 base = vec3(0.5), glow = vec3(0.0); float alpha = 1.0, lightBone = 0.0;
  // ---- skin of each species ----
  if (e == 0) {
    base = mix(vec3(0.55, 0.62, 0.66), vec3(0.03, 0.09, 0.07), smoothstep(0.02, 0.09, y));
    float redInk = smoothstep(0.01, -0.035, y) * smoothstep(0.3, 0.5, u);
    base = mix(base, vec3(0.85, 0.02, 0.01), redInk);
    float remove = band(y, 0.022 + 0.018 * sin(u * 3.0), 0.028) * smoothstep(0.02, 0.12, u) * (1.0 - smoothstep(0.82, 0.96, u));
    base = mix(base, vec3(0.0, 0.55, 0.95), remove);
    glow = vec3(0.0, 0.55, 1.0) * remove * (0.35 + uNight * 2.4);
    if (swim) { base = mix(vec3(0.35, 0.5, 0.55), vec3(0.8, 0.05, 0.02), redInk + smoothstep(0.55, 0.75, u) * 0.7); alpha = 0.6; }
    lightBone = remove;
  } else if (e == 1) {
    base = mix(vec3(1.0, 0.16, 0.02), vec3(0.95, 0.03, 0.28), smoothstep(-0.1, 0.16, y + (vSeed - 0.5) * 0.1));
    base = mix(base, vec3(1.0, 0.45, 0.05), smoothstep(-0.02, -0.14, y));
    float stroke = band(y - (u - 0.15) * -0.28, 0.01, 0.014) * step(0.08, u) * step(u, 0.3);
    base = mix(base, vec3(0.75, 0.35, 1.0), stroke);
    if (vSeed > 0.86) base = mix(vec3(0.75, 0.02, 0.45), vec3(0.3, 0.05, 0.7), smoothstep(0.2, 0.7, u));
    if (swim) { base = mix(base, vec3(1.0, 0.55, 0.12), vUv.y * 0.8); alpha = 0.82 - vUv.y * 0.3; }
    glow = vec3(1.0, 0.12, 0.4) * band(y, -0.01, 0.02) * step(0.3, u) * uNight * 1.6;
  } else if (e == 2) {
    base = mix(vec3(1.0, 0.68, 0.0), vec3(1.0, 0.86, 0.05), smoothstep(-0.2, 0.2, y));
    if (vSeed > 0.62) {   // palette tang: blue with a yellow tail
      base = vec3(0.005, 0.09, 0.75);
      base = mix(base, vec3(0.005, 0.008, 0.04), band(y - 0.09 * sin(u * 4.2), 0.07, 0.07) * step(0.2, u) * step(u, 0.85));
      if (vObj.x < -0.4) base = vec3(1.0, 0.75, 0.02);
    } else base = mix(base, vec3(0.95, 0.97, 1.0), 1.0 - smoothstep(0.7, 1.0, length(vec2((u - 0.86) / 0.05, y / 0.011))));
    if (swim) { base *= 1.05; alpha = 0.9; if (vSeed > 0.62 && vPart == 1.0 && vObj.x > -0.4) base = mix(vec3(0.005, 0.05, 0.5), vec3(0.0, 0.01, 0.05), step(0.82, vUv.y)); }
    glow = vec3(1.0, 0.8, 0.1) * pow(1.0 - abs(dot(n, v)), 2.0) * uNight;
  } else if (e == 3) {
    base = vec3(1.0, 0.22, 0.0);
    float c = u + y * y * 1.6;
    float white = max(max(band(c, 0.27, 0.05), band(u - abs(y) * 0.15, 0.56, 0.065)), band(u, 0.87, 0.04));
    float black = max(max(band(c, 0.27, 0.07), band(u - abs(y) * 0.15, 0.56, 0.088)), band(u, 0.87, 0.06)) - white;
    base = mix(base, vec3(0.008), clamp(black, 0.0, 1.0)); base = mix(base, vec3(0.9, 0.93, 0.95), white);
    if (swim) { base = mix(vec3(1.0, 0.25, 0.0), vec3(0.01), smoothstep(0.72, 0.82, vUv.y)); alpha = 0.95; }
    glow = vec3(0.2, 0.9, 1.0) * white * uNight;
    lightBone = white;
  } else if (e == 4) {
    if (vSeed > 0.5) {      // emperor angelfish
      float fz = sin(6.28318 * (y + 0.07 * sin(u * 6.0) - u * 0.12) * 11.0), aa = fwidth(fz) * 0.8 + 1e-4;
      float l = smoothstep(aa, -aa, fz);
      base = mix(vec3(0.006, 0.025, 0.30), vec3(1.0, 0.68, 0.02), l);
      float mask = band(u, 0.17, 0.055) * smoothstep(-0.1, 0.02, y);
      base = mix(base, vec3(0.005), mask); base = mix(base, vec3(0.3, 0.75, 1.0), band(u, 0.235, 0.012));
      if (u < 0.1) base = vec3(0.75, 0.8, 0.85);
    } else {               // silver freshwater angelfish
      base = vec3(0.62, 0.68, 0.70);
      float l = max(max(band(u, 0.14, 0.035), band(u, 0.46, 0.06)), band(u, 0.82, 0.05));
      base = mix(base, vec3(0.01, 0.012, 0.02), l);
      base = mix(base, vec3(0.9, 0.6, 0.1), smoothstep(0.12, 0.3, y) * (1.0 - l) * 0.6);
    }
    if (swim) { base = mix(base, vSeed > 0.5 ? vec3(1.0, 0.6, 0.02) : vec3(0.7, 0.8, 0.85), smoothstep(0.3, 1.0, vUv.y)); alpha = 0.95 - 0.25 * vUv.y; }
    glow = base * uNight * 0.5 * band(fract(u * 6.0), 0.5, 0.12);
  } else if (e == 5) {
    vec3 c1 = vSeed < 0.34 ? vec3(0.75, 0.0, 0.07) : vSeed < 0.67 ? vec3(0.03, 0.12, 0.95) : vec3(0.55, 0.02, 0.75);
    vec3 c2 = vSeed < 0.34 ? vec3(1.0, 0.45, 0.05) : vSeed < 0.67 ? vec3(0.0, 0.85, 0.85) : vec3(1.0, 0.25, 0.55);
    base = mix(c1 * 0.5, c1, smoothstep(0.0, 0.4, u));
    if (swim) { base = mix(c1, c2, smoothstep(0.15, 0.9, vUv.y + 0.18 * sin(vUv.x * 5.0))); alpha = 0.9 - 0.48 * vUv.y; }
    glow = c2 * (swim ? smoothstep(0.55, 1.0, vUv.y) : 0.0) * (0.15 + uNight * 1.7);
  } else if (e == 6) {
    float underbelly = smoothstep(0.004, -0.028, y + 0.01 * sin(u * 30.0) - (u - 0.4) * 0.02);
    base = mix(vec3(0.11, 0.17, 0.23), vec3(0.72, 0.76, 0.78), underbelly);
    float gill = band(fract((u - 0.2) * 40.0), 0.5, 0.13) * step(0.2, u) * step(u, 0.3) * band(y, -0.01, 0.028);
    base *= 1.0 - gill * 0.6;
    if (swim) base = mix(vec3(0.11, 0.17, 0.23), vec3(0.04, 0.06, 0.09), smoothstep(0.6, 1.0, vUv.y));
  } else {
    float up = smoothstep(-0.006, 0.006, vObj.y);
    float z = abs(vObj.z);
    float m = smoothstep(0.55, 0.62, fbm(vObj * 8.0));
    vec3 back = mix(vec3(0.010, 0.022, 0.050), vec3(0.035, 0.070, 0.13), smoothstep(0.1, 0.7, z));
    float shoulder = (1.0 - smoothstep(0.05, 0.2, length(vec2((vObj.x - 0.12) * 2.0, z - 0.24)) + (noise(vObj * 11.0) - 0.5) * 0.12)) * up;
    back = mix(back, vec3(0.45, 0.52, 0.60), shoulder * (0.6 + 0.4 * m));
    back = mix(back, vec3(0.16, 0.26, 0.40), smoothstep(0.72, 0.80, noise(vObj * 27.0)) * 0.6);
    vec3 belly = vec3(0.80, 0.82, 0.80);
    belly *= 1.0 - 0.75 * band(fract(vObj.x * 20.0), 0.5, 0.17) * step(0.02, vObj.x) * step(vObj.x, 0.22) * band(z, 0.11, 0.06);
    belly = mix(belly, vec3(0.03, 0.05, 0.09), smoothstep(0.55, 0.78, z));
    base = mix(belly, back, up);
    glow = vec3(0.1, 0.8, 1.0) * smoothstep(0.70, 0.82, noise(vObj * 30.0)) * up * uNight * 2.2;
    lightBone = shoulder;
  }

  // ---- scales ----
  float scale = 0.0, spark = 0.0;
  if (vPart == 0.0 && e < 6) {
    vec2 q = vec2(u * (e < 2 ? 34.0 : 46.0), vUv.y * (e < 2 ? 30.0 : 44.0));
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 f = fract(q) - 0.5, id = floor(q);
    float crisp = 1.0 - smoothstep(0.35, 1.1, length(fwidth(q)));
    scale = smoothstep(0.25, 0.55, length(f - vec2(0.2, 0.0))) * crisp;
    vec3 ne = normalize(n + (vec3(h31(vec3(id, 1.0)), h31(vec3(id, 2.0)), h31(vec3(id, 3.0))) - 0.5) * 0.7);
    spark = pow(max(dot(ne, normalize(SUN + v)), 0.0), 60.0) * crisp * step(0.2, u) * smoothstep(0.45, 0.2, length(f));
  }
  // Fins are fabric: rays that split near the tip, a wavy hem
  // and denser cloth at the root.
  float radius = 1.0, spine = 0.0;
  if (swim) {
    float rx = vUv.x * 3.0, w = fwidth(rx) * 1.2;
    float nit = 1.0 - smoothstep(0.25, 0.8, w);
    spine = 1.0 - smoothstep(0.08, 0.08 + w + 0.03, abs(fract(rx) - 0.5));
    float thin = 1.0 - smoothstep(0.07, 0.07 + w * 2.0 + 0.03, abs(fract(rx * 2.0) - 0.5));
    spine = max(spine, thin * 0.6 * smoothstep(0.45, 0.8, vUv.y)) * nit;
    float bar = 0.975 - 0.075 * abs(sin(vUv.x * 4.712)) - 0.025 * sin(vUv.x * 13.0 + vSeed * 9.0);
    if (e >= 6) bar = 2.0;
    float fw = fwidth(vUv.y) + 0.006;
    float cut = 1.0 - smoothstep(bar - fw, bar + fw, vUv.y);
    if (cut < 0.02) discard;
    float tip = e == 5 ? 0.55 : e == 0 ? 0.6 : e == 4 ? 0.82 : e == 1 ? 0.72 : 0.94;
    alpha = mix(1.0, tip, smoothstep(0.1, 0.85, vUv.y));
    alpha = mix(alpha, 1.0, spine * 0.8) * cut;
    radius = (0.86 + 0.5 * spine) * (1.0 + 0.28 * vFold);
  }

  if (vPart == 2.0) {                       // eye: iris, pupil and a point of light
    float ang = dot(n, normalize(vec3(0.0, 0.0, 1.0)));
    float center = max(dot(n, v), 0.0);
    base = mix(vec3(0.01), e == 6 ? vec3(0.05) : vec3(0.85, 0.75, 0.45), smoothstep(0.86, 0.72, center));
    alpha = 1.0;
  }

  float ndv = max(dot(n, v), 0.0), diffuse = max((dot(n, SUN) + 0.45) / 1.45, 0.0);
  float c = caustic(vPos);
  vec3 h = normalize(SUN + v);
  float spec = pow(max(dot(n, h), 0.0), 70.0);
  float rim = swim ? 0.0 : pow(1.0 - ndv, 2.6);
  float reflection = vPart == 2.0 ? smoothstep(0.93, 0.97, dot(n, normalize(v + SUN * 0.7))) : 0.0;

  if (uBlood > 0.5) {
    // Engraving: each fish is a small moon. Light comes from the upper left, the dark
    // side fades into black, a thin rim cuts out the silhouette.
    // Only the anthias and the veiltails are crimson; the rest is bone.
    bool carmine = e == 1 || e == 5;
    float pattern = dot(base, vec3(0.45, 0.42, 0.13));
    float bright = mix(0.3, 1.0, smoothstep(0.015, 0.42, pattern));
    if (e == 3) bright = mix(pattern < 0.2 ? 0.08 : 0.42, 1.25, lightBone);
    float shape = pow(clamp(dot(n, LIGHT) * 0.88 + 0.12, 0.0, 1.0), 1.5);
    float outline = pow(1.0 - ndv, 1.7) * (0.55 + 0.45 * n.y);
    float tone = 0.05 + shape * bright * (1.08 - scale * 0.42) + c * 0.12 * max(n.y, 0.0);
    tone = max(tone, outline * 1.5);
    if (e == 0) tone = max(tone * 0.8, lightBone);       // the bright line that makes a neon
    if (e == 7) {   // halftone back, shoulders and spots in bone, light belly
      float paint = smoothstep(0.66, 0.74, noise(vObj * 17.0)) * step(0.0, vObj.y);
      float skin = vObj.y > 0.0 ? 0.3 + lightBone * 0.7 + paint * 0.55 - 0.22 * (1.0 - smoothstep(0.02, 0.2, abs(vObj.z))) : 0.95;
      tone = max(0.05 + shape * skin * 0.66, outline * 1.2);
    }
    float br = smoothstep(0.6, 0.9, pow(max(dot(n, normalize(LIGHT + v)), 0.0), 60.0) + spark * 0.5) + reflection;
    if (e == 7) br = reflection;
    if (swim) {
      tone = (0.16 + 0.4 * spine + 0.3 * smoothstep(0.75, 0.95, vUv.y)) * (1.0 + 0.55 * vFold);
      if (e >= 6) tone = shape * 0.8 + 0.06;
      br = 0.0;
      if (alpha < 0.4) discard;
    }
    if (vPart == 2.0) { tone = smoothstep(0.93, 0.8, ndv) * 0.8; br = reflection; }
    tone += vFright * 0.08 + dot(glow, vec3(0.35)) * uNight;
    br += vSel * rim * rim;
    tone *= mix(1.0, 0.65, uNight);
    // The bigger the fish, the sooner it fades when it gets close to the lens.
    float lens = mix(smoothstep(vSize * 1.5, vSize * 2.8, length(vPos - uCam)), 1.0, vSel);
    tone *= lens; br *= lens;
    vec4 t = ink(carmine ? tone : 0.0, carmine ? 0.0 : tone, br, vPos);
    // Once faded it also loses the rim line: it starts counting as background.
    // Here the fin is opaque and stores its own distance: otherwise it inherited the
    // background's, and the surface line cut it in half.
    color = vec4(t.rgb, lens < 0.4 ? 200.0 : t.a);
    return;
  }

  base *= 1.0 - scale * 0.28;
  vec3 amb = mix(vec3(0.06, 0.16, 0.27), vec3(0.012, 0.035, 0.11), uNight);
  vec3 low = mix(vec3(0.30, 0.24, 0.15), vec3(0.01, 0.02, 0.04), uNight);
  vec3 sun = mix(vec3(1.05, 0.98, 0.84), vec3(0.07, 0.14, 0.32), uNight);
  vec3 lightAmb = mix(low, amb * 1.9, n.y * 0.5 + 0.5);
  vec3 cr = base * radius * (lightAmb + sun * diffuse * diffuse * (0.75 + 1.1 * c * max(n.y + 0.2, 0.0)));
  // Iridescence: a thin film that changes color with the angle.
  vec3 iris = gamut(ndv * 1.3 + u * 0.9 + vSeed * 0.3);
  cr += iris * (base * 0.6 + 0.08) * (1.0 - ndv) * 0.55 * kindBody * sun;
  cr += sun * (spec * (vPart == 2.0 ? 0.0 : swim ? 0.06 : e == 7 ? 0.16 : 0.65) + spark * (e == 4 ? 0.2 : 0.6) * iris);
  // Backlight: the outline lights up with the water behind.
  cr += mix(vec3(0.10, 0.55, 0.80), base, 0.55) * rim * 0.42 * mix(1.0, 0.35, uNight);
  if (swim) cr = cr * 0.85 + base * sun * pow(max(dot(-v, normalize(vec3(0.2, 0.6, -0.75))), 0.0), 2.0) * 0.45;
  cr += glow * (0.35 + 0.65 * uNight);
  cr += vec3(1.0, 1.0, 0.9) * reflection * mix(2.0, 0.5, uNight);
  cr += vec3(0.4, 0.8, 1.0) * vSel * rim * rim * 0.8;
  vec4 f = mist(cr, vPos);
  color = vec4(f.rgb, swim ? alpha : f.a);
}`

// ---------------------------------------------------------------- food
export const foodVS = cab + common + `
layout(location = 4) in vec4 iA;
out vec3 vPos; out vec2 vQ; flat out float vRemain, vId;
uniform vec3 uRight, uUp;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float a = uTime * 1.6 + float(gl_InstanceID) * 2.1;
  vec2 rq = mat2(cos(a), -sin(a), sin(a), cos(a)) * q * vec2(1.0, 0.65);
  float t = iA.w > 0.0 ? (0.06 + 0.07 * iA.w) * (0.7 + 0.6 * fract(float(gl_InstanceID) * 0.618)) : 0.0;
  vPos = iA.xyz + (uRight * rq.x + uUp * rq.y) * t; vQ = q; vRemain = iA.w; vId = float(gl_InstanceID);
  gl_Position = uVP * vec4(vPos, 1.0);
}`
export const foodFS = cab + common + `
in vec3 vPos; in vec2 vQ; flat in float vRemain, vId; out vec4 color;
void main() {
  float rim = 0.75 + 0.25 * sin(atan(vQ.y, vQ.x) * 3.0 + vId);   // a torn flake, not a coin
  if (vRemain <= 0.0 || length(vQ) > rim) discard;
  float light = 0.7 + 0.6 * max(0.0, -vQ.x * 0.5 + vQ.y * 0.8);
  if (uBlood > 0.5) { color = ink(0.0, 0.9 * light, step(0.6, 1.0 - length(vQ - vec2(-0.25, 0.3))), vPos); return; }
  vec3 base = mix(vec3(0.85, 0.30, 0.03), vec3(0.55, 0.45, 0.02), fract(vId * 0.37));
  vec4 f = mist(base * light * mix(1.5, 0.8, uNight) + vec3(0.6, 0.4, 0.05) * uNight, vPos);
  color = f;
}`

// ---------------------------------------------------------------- bubbles and particles (after the scene)
export const bubbleVS = cab + common + `
layout(location = 4) in vec4 iA;
out vec3 vPos; out vec2 vQ;
uniform vec3 uRight, uUp;
void main() {
  vQ = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float w = 1.0 + 0.08 * sin(uTime * 9.0 + float(gl_InstanceID));
  vPos = iA.xyz + (uRight * vQ.x * w + uUp * vQ.y / w) * iA.w;
  gl_Position = uVP * vec4(vPos, 1.0);
}`
export const bubbleFS = cab + common + `
in vec3 vPos; in vec2 vQ; out vec4 color;
uniform sampler2D uScene; uniform vec2 uSize;
void main() {
  float r = length(vQ); if (r > 1.0) discard;
  vec2 uv = gl_FragCoord.xy / uSize;
  float d = length(vPos - uCam);
  if (texture(uScene, uv).a < d) discard;
  float z = sqrt(1.0 - r * r), rimLine = pow(r, 4.0);
  float light = smoothstep(0.34, 0.12, length(vQ - vec2(-0.36, 0.42))), echo = smoothstep(0.2, 0.05, length(vQ - vec2(0.38, -0.46)));
  if (uBlood > 0.5) {
    float rim = smoothstep(0.55, 0.95, r);
    color = vec4(rim * 0.15, rim * 0.6, light, smoothstep(1.0, 0.94, r) * max(rim, light)); return;
  }
  // Refraction: the bubble flips and magnifies what is behind it.
  vec2 detour = -vQ * (1.0 - z) * 0.035 - vQ * 0.006;
  vec3 behind = texture(uScene, uv + detour).rgb;
  vec3 c = behind * 1.08 + mix(vec3(0.35, 0.8, 0.95), vec3(0.1, 0.5, 0.9), uNight) * rimLine * mix(0.75, 0.55, uNight);
  c += vec3(1.0, 1.0, 0.95) * (light * 1.8 + echo * 0.5) * mix(1.0, 0.4, uNight);
  color = vec4(c, smoothstep(1.0, 0.9, r));
}`

export const dustVS = cab + common + `
out float vBri; out vec3 vColor;
uniform vec2 uSize; uniform sampler2D uScene;
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float i = float(gl_VertexID);
  vec3 p = vec3(h(i * 1.1) * 48.0, h(i * 2.3) * 14.0, h(i * 3.7) * 34.0);
  p += vec3(uTime * 0.12 + sin(uTime * 0.3 + i) * 0.4, -uTime * 0.07 + sin(uTime * 0.5 + i * 1.7) * 0.25, cos(uTime * 0.23 + i * 0.7) * 0.35);
  p = mod(p, vec3(48.0, 14.0, 34.0)) - vec3(24.0, 0.0, 17.0);
  gl_Position = uVP * vec4(p, 1.0);
  float d = length(p - uCam);
  vec2 uv = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
  float alive = step(d, textureLod(uScene, uv, 0.0).a);
  float spark = 0.5 + 0.5 * sin(uTime * (0.6 + h(i) * 1.8) + i);
  float big = step(0.985, h(i * 5.1));
  gl_PointSize = clamp((0.035 + big * 0.05 + uNight * 0.02) * uSize.y / d * 1.2, 1.0, 9.0);
  vBri = alive * (0.12 + 0.35 * spark + big * 0.3) * smoothstep(2.0, 7.0, d) * exp(-max(d - 25.0, 0.0) * 0.06);
  vColor = mix(vec3(0.55, 0.85, 0.85), h(i * 7.3) > 0.82 ? vec3(0.9, 0.2, 1.0) : vec3(0.1, 1.0, 0.75), uNight) * (1.0 + uNight * 3.0 * spark * spark);
}`
export const dustFS = cab + common + `
in float vBri; in vec3 vColor; out vec4 color;
void main() {
  float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vBri;
  if (uBlood > 0.5) { color = vec4(0.0, a * 0.7, 0.0, a); return; }
  color = vec4(vColor * a, 0.0);
}`

// ---------------------------------------------------------------- post
export const raysFS = cab + common + `
in vec2 vUv; out vec4 color;
uniform sampler2D uScene;
uniform vec3 uDir, uRight, uUp;
void main() {
  vec3 d = normalize(uDir + uRight * (vUv.x * 2.0 - 1.0) + uUp * (vUv.y * 2.0 - 1.0));
  float end = min(texture(uScene, vUv).a, 55.0);
  float stride = end / 28.0;
  float t = stride * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float sum = 0.0;
  for (int i = 0; i < 28; i++) {
    vec3 p = uCam + d * t; t += stride;
    if (p.y > HEIGHT || p.y < 0.0) continue;
    vec2 q = p.xz + SUN.xz / SUN.y * (HEIGHT - p.y) - vec2((HEIGHT - p.y) * 0.35, 0.0);
    float a = textureLod(uCaustic, vec2(q.x * 0.028 + uTime * 0.006, q.y * 0.012 + uTime * 0.003), 3.0).r;
    float b = textureLod(uCaustic, vec2(q.x * 0.045 - uTime * 0.008, q.y * 0.02 + 0.4), 3.0).r;
    float beam = smoothstep(0.12, 0.42, a * b * 2.2 + a * 0.15);
    sum += beam * stride * exp(-(HEIGHT - p.y) * 0.13) * exp(-t * 0.02);
  }
  sum *= 0.032;
  color = vec4(sum, sum, sum, 1.0);
}`

export const downFS = cab + `
in vec2 vUv; out vec4 color; uniform sampler2D uTex; uniform vec2 uStep;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.25;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0) * uStep;
    c += texture(uTex, vUv + o).rgb * 0.1875;
  }
  color = vec4(c, 1.0);
}`

export const finalFS = cab + `
in vec2 vUv; out vec4 color;
uniform sampler2D uScene, uRays, uB1, uB2, uB3, uB4;
uniform float uNight, uBlood, uTime, uFocus, uCell;
uniform vec4 uWave;   // x, y on screen, age, aspect
vec3 lit(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 uv = vUv; float wave = 0.0;
  if (uWave.z < 1.6) {       // the tap on the glass
    vec2 q = (vUv - uWave.xy) * vec2(uWave.w, 1.0); float r = length(q);
    float front = uWave.z * 1.1;
    for (int k = 0; k < 3; k++) {
      float f = smoothstep(0.035, 0.0, abs(r - front + float(k) * 0.09)) * exp(-uWave.z * 2.6) * (1.0 - float(k) * 0.3);
      wave += f;
    }
    uv -= normalize(q + 1e-5) * wave * 0.02 / vec2(uWave.w, 1.0);
  }
  vec2 c = vUv - 0.5;
  float vignette = 1.0 - dot(c, c) * 0.75;
  if (uBlood > 0.5) {
    // Halftone engraving: a grid fixed on screen, at 45 degrees, where the dot
    // grows with the light. Without thresholds, the drawing does not flicker when everything moves.
    vec2 screen = 1.0 / fwidth(vUv);
    float css = uCell / 2.1;
    vec4 here = texture(uScene, uv);
    vec3 t = here.rgb;
    float d = here.a, focus = max(uFocus, 20.0);
    // Three planes: bright foreground, restrained middle, almost black background.
    float plane = 1.22 - 0.42 * smoothstep(-2.5, 2.0, d - focus) - 0.56 * smoothstep(4.0, 11.0, d - focus);
    if (d > 150.0) plane = 1.0;
    plane *= mix(0.76, 1.0, smoothstep(9.0, 18.0, d));   // up close the halftone and the scales remain
    vec2 lightOf = vec2(-0.55, 0.83) * css / screen;
    // Rim light: whoever is in front gets a bright line on the lit side,
    float cutout = smoothstep(0.55, 1.5, texture(uScene, uv + lightOf * 2.2).a - d) * step(d, 90.0);
    // and whoever is behind darkens, so silhouettes never merge.
    float front = min(texture(uScene, uv - lightOf * 3.0).a,
                       min(texture(uScene, uv + vec2(3.0 * css / screen.x, 0.0)).a, texture(uScene, uv - vec2(0.0, 3.0 * css / screen.y)).a));
    float shadow = d - front > 0.9 && front < 40.0 ? 0.12 : 1.0;
    // The beam that comes down from above and centers the composition.
    vec2 from = (uv - vec2(0.47, 1.42)) * vec2(uWave.w, 1.0);
    float ang = atan(from.x, -from.y);
    float cone = smoothstep(0.46, 0.10, abs(ang));
    float threads = 0.62 + 0.38 * sin(ang * 31.0 + sin(ang * 13.0 + uTime * 0.21) + uTime * 0.13) * sin(ang * 17.0 - uTime * 0.11);
    float water = 1.0 - smoothstep(0.02, 0.10, t.r + t.g);
    float beam = cone * threads * water * smoothstep(0.28, 0.95, uv.y) * smoothstep(focus - 1.0, focus + 4.0, d);
    float light = (0.86 + 0.24 * cone) * vignette * plane * shadow;
    vec3 halo = texture(uB2, uv).rgb;
    float redInk = (t.r + halo.r * 0.08) * light + wave * 0.8;
    float bone = t.g * light;
    float thread = cutout * plane * (0.55 + 0.25 * cone);
    bool carmine = redInk > bone;
    float v = clamp((max(redInk, bone) - 0.02) * 1.18, 0.0, 1.0);
    v = mix(v, v * v * (3.0 - 2.0 * v), 0.55);
    v -= 0.3 * max(v - 0.62, 0.0);     // only the point of light closes into full bone
    v = max(v, thread);
    v = max(v, beam * 0.17 * (1.0 - uNight * 0.7));
    vec2 g = mat2(0.7071, 0.7071, -0.7071, 0.7071) * gl_FragCoord.xy / uCell;
    float r = length(fract(g) - 0.5), aa = 0.6 / uCell;
    float radiusPoint = 0.76 * pow(v, 0.6);
    float cover = (1.0 - smoothstep(radiusPoint - aa, radiusPoint + aa, r)) * smoothstep(0.025, 0.07, v);
    vec3 black = vec3(0.047, 0.045, 0.047);
    vec3 tinted = carmine
      ? mix(mix(vec3(0.50, 0.05, 0.12), vec3(0.93, 0.14, 0.26), smoothstep(0.12, 0.62, v)), vec3(1.0, 0.62, 0.65), smoothstep(0.78, 1.0, v))
      : mix(vec3(0.52, 0.49, 0.47), vec3(0.98, 0.96, 0.92), smoothstep(0.15, 0.82, v));
    vec3 result = mix(black, tinted, cover);
    float br = (t.b + halo.b * 0.4) * min(plane, 1.0);
    result = mix(result, vec3(1.0, 0.98, 0.95), smoothstep(0.35, 0.6, br));
    color = vec4(result, 1.0); return;
  }
  vec4 scene = texture(uScene, uv);
  // Slight depth of field: away from the focal plane the image softens.
  float blur = clamp((abs(scene.a - uFocus) - uFocus * 0.22) / (uFocus * 0.9), 0.0, 0.8);
  vec3 b1 = texture(uB1, uv).rgb, b2 = texture(uB2, uv).rgb, b3 = texture(uB3, uv).rgb, b4 = texture(uB4, uv).rgb;
  vec3 h = mix(scene.rgb, b1, blur);
  float ab = dot(c, c) * 0.006;
  if (blur < 0.05) h.r = mix(h.r, texture(uScene, uv + c * ab).r, 0.6);
  float cut = mix(1.0, 0.35, uNight);
  vec3 bloom = max(b1 - cut, 0.0) * 0.20 + max(b2 - cut * 0.85, 0.0) * 0.25 + max(b3 - cut * 0.7, 0.0) * 0.30 + max(b4 - cut * 0.6, 0.0) * 0.25;
  h += bloom * mix(0.9, 2.2, uNight) + (b3 + b4) * mix(0.004, 0.05, uNight);
  h += texture(uRays, uv).r * mix(vec3(0.20, 0.62, 0.68), vec3(0.04, 0.10, 0.30), uNight);
  h += vec3(0.6, 0.9, 1.0) * wave * 0.5;
  vec3 m = lit(h * mix(0.92, 1.2, uNight));
  m = pow(m, vec3(1.0 / 2.2));
  m = mix(vec3(dot(m, vec3(0.3, 0.6, 0.1))), m, 1.2);
  m = mix(m, m * m * (3.0 - 2.0 * m), 0.42) * vignette;
  m += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  color = vec4(m, 1.0);
}`
