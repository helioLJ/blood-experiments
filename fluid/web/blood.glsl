// The Blood scene in 3D: Blood summarizes the liquid into up to 80 capsules and here a ray looks for
// the surface of their smooth union. From it come real normals, thickness and studio reflections.
// Each screen tile only looks at the capsules crossing it, which is why it fits in 60 fps.
precision highp usampler2D;
uniform sampler2D uPrim, uWallAt;    // uPrim: row 0 = tip a + radius, row 1 = tip b
uniform usampler2D uMask;         // one bit per capsule, in each tile
uniform vec2 uGrid, uScreen;
uniform float uTime;

const vec3 COLOR = vec3(0.851, 0.071, 0.184);
const int MAXL = 48;
vec4 A[MAXL];
vec3 B[MAXL];
int N = 0;

float map(vec3 p) {
  float d = 1.0;
  for (int i = 0; i < N; i++) {
    vec3 pa = p - A[i].xyz, ba = B[i] - A[i].xyz;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    float di = length(pa - ba * h) - A[i].w;
    // Small droplets barely stick; large bodies merge generously.
    float k = clamp(A[i].w * 1.3, 0.012, 0.11);
    float m = clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0);
    d = mix(di, d, m) - k * m * (1.0 - m);
  }
  // Two families of waves: a wide one that changes the silhouette, and a short one on the skin.
  float t = uTime;
  d += 0.008 * sin(9.0 * p.x + 1.1 * t) * sin(10.0 * p.y - 0.9 * t) * sin(8.0 * p.z + 0.7 * t + 1.0);
  d += 0.0022 * sin(23.0 * p.x - 2.1 * t + 10.0 * p.y) * sin(20.0 * p.y + 1.7 * t) * sin(26.0 * p.z + t);
  return d;
}

vec3 normal(vec3 p) {
  vec2 e = vec2(0.003, -0.003);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

// A soft rectangular light box, seen from a reflection.
float softbox(vec3 r, vec3 dir, float width, float alt) {
  float z = dot(r, dir);
  if (z <= 0.0) return 0.0;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.001), dir)), up = cross(dir, side);
  vec2 q = vec2(dot(r, side), dot(r, up)) / z;
  float radius = min(width, alt);
  vec2 d = abs(q) - vec2(width, alt) + radius;
  float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
  return smoothstep(0.09, -0.02, dist);
}

vec3 studio(vec3 r) {
  vec3 c = vec3(0.012, 0.006, 0.008) + COLOR * pow(clamp(-r.y, 0.0, 1.0), 2.0) * 0.45;
  c += vec3(1.0, 0.96, 0.93) * softbox(r, normalize(vec3(-0.6, 0.55, 0.55)), 0.16, 0.42) * 1.5;
  c += vec3(1.0, 0.75, 0.75) * softbox(r, normalize(vec3(0.85, 0.1, 0.35)), 0.06, 0.7) * 1.1;
  c += vec3(1.0, 0.9, 0.9) * softbox(r, normalize(vec3(0.1, 0.95, -0.1)), 0.5, 0.2) * 0.9;
  c += COLOR * softbox(r, normalize(vec3(-0.8, -0.3, -0.4)), 0.5, 0.5) * 1.6;
  // Thin ribbons of light: they are what draws the surface relief.
  float ribbon = smoothstep(0.93, 1.0, sin(r.y * 9.0 + r.x * 3.0)) * clamp(r.z + 0.3, 0.0, 1.0);
  c += mix(COLOR, vec3(1.0, 0.8, 0.8), 0.35) * ribbon * 0.4;
  return c;
}

vec3 skin(vec3 p) {
  vec3 n = normal(p), r = reflect(vec3(0, 0, -1), n);
  float nv = clamp(n.z, 0.0, 1.0);
  float fres = 0.05 + 0.95 * pow(1.0 - nv, 4.0);
  // The thinner the liquid at that point, the more light passes through.
  float thin = clamp(1.0 + map(p - n * 0.1) / 0.1, 0.0, 1.0);
  float open = clamp(map(p + n * 0.075) / 0.075, 0.0, 1.0);
  // Absorption: the thick core swallows the light and turns almost black.
  float background = smoothstep(0.03, 0.2, p.z);
  vec3 c = COLOR * (0.04 + 0.3 * clamp(dot(n, normalize(vec3(-0.5, 0.7, 0.6))), 0.0, 1.0)) * (0.45 + 0.55 * open) * (1.0 - 0.6 * background);
  c += COLOR * COLOR * thin * 0.6;
  // Light that came in at the upper left leaves through the lower edge.
  c += COLOR * pow(clamp(dot(n.xy, vec2(0.55, -0.84)), 0.0, 1.0), 2.0) * 0.35;
  c += COLOR * pow(1.0 - nv, 2.0) * 0.45;
  c += studio(r) * (0.16 + fres);
  c += vec3(1.0) * pow(clamp(dot(r, normalize(vec3(-0.35, 0.5, 0.8))), 0.0, 1.0), 220.0) * 1.4;
  return c;
}

void main() {
  float asp = uScreen.x / uScreen.y;
  vec2 p = vec2((v.x - 0.5) * asp, 0.5 - v.y);
  float halo = length(p) * 2.0;
  vec3 c = vec3(0.030, 0.022, 0.026) + COLOR * 0.13 * exp(-halo * halo * 1.6);
  uvec4 mask = texelFetch(uMask, ivec2(v * vec2(textureSize(uMask, 0))), 0);
  float zmax = 0.0;
  for (int w = 0; w < 4; w++) {
    uint m = mask[w];
    while (m != 0u && N < MAXL) {
      uint low = m & (~m + 1u);
      int i = w * 32 + int(floatBitsToUint(float(low)) >> 23) - 127;
      m ^= low;
      A[N] = texelFetch(uPrim, ivec2(i, 0), 0);
      B[N] = texelFetch(uPrim, ivec2(i, 1), 0).xyz;
      zmax = max(zmax, max(A[N].z, B[N].z) + A[N].w);
      N++;
    }
  }
  float pixel = 1.0 / uScreen.y;
  if (N > 0) {
    float z = zmax + 0.04, near = 1.0, zperto = 0.0;
    bool found = false;
    for (int i = 0; i < 44; i++) {
      float d = map(vec3(p, z));
      if (d < near) { near = d; zperto = z; }
      if (d < 0.0009) { found = true; break; }
      z -= d * 0.92;
      if (z < -zmax) break;
    }
    // A red glow leaks around it; the edge is smoothed by how close the ray passed.
    c += COLOR * 0.16 * exp(-max(near, 0.0) * 60.0);
    if (found) c = skin(vec3(p, z));
    else if (near < pixel * 1.6) c = mix(c, skin(vec3(p, zperto)), 1.0 - clamp(near / (pixel * 1.6), 0.0, 1.0));
  }
  vec2 uv = (1.0 + v * (uGrid - 2.0)) / uGrid;
  float dist = texture(uWallAt, uv).r;
  float aap = max((uGrid.y - 2.0) / uScreen.y, 0.05);
  float wallAt = 1.0 - smoothstep(-aap, aap, dist);
  if (wallAt > 0.0) c = mix(c, vec3(0.07, 0.062, 0.07) + (1.0 - smoothstep(0.0, 4.0, -dist)) * 0.09, wallAt);
  color = vec4(c, 1.0);
}
