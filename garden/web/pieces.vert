layout(location = 0) in vec4 a0;   // kind, ax, ay, highA
layout(location = 1) in vec4 a1;   // bx, by, highB, species
layout(location = 2) in vec4 a2;   // size, rootX, girth, burning
uniform sampler2D uLight, uField;
uniform vec2 uGrid, uScreen, uOff;
uniform float uEsc, uT, uHour;
out vec2 vP;            // local position, in cells
flat out vec4 vD;       // kind, species, size, seed
flat out vec4 vE;       // length, girth, burning, nearby fire
flat out vec2 vQ;
out vec3 vLight;

const float RADIUS[6] = float[](10.5, 16.0, 10.5, 7.5, 11.5, 9.5);

void main() {
  int kind = int(a0.x);
  int species = int(a1.w);
  vec2 A = a0.yz + 0.5, B = a1.xy + 0.5;
  A.x += wind(a0.w, a2.y, uT);
  B.x += wind(a1.z, a2.y, uT);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);   // 0..1
  float seed = fract(a1.x * 0.3713 + a1.y * 0.6181);
  vec2 q, local;
  float comp = 0.0, gr = a2.z;
  if (kind == 1) {
    vec2 e = B - A; comp = max(length(e), 0.01); vec2 d = e / comp, n = vec2(-d.y, d.x);
    float m = gr + 1.2;
    local = vec2((corner.x * 2.0 - 1.0) * m, corner.y * (comp + 2.0 * m) - m);
    q = A + n * local.x + d * local.y;
  } else if (kind == 4) {
    vec2 e = B - A; e.y += sin(uT * 2.0 + seed * 20.0) * 0.5;
    comp = max(length(e), 0.01) * (species == 1 ? 1.35 : 1.5); vec2 d = normalize(e), n = vec2(-d.y, d.x);
    comp *= 0.25 + 0.75 * a2.x;
    float m = comp * 0.45 + 1.0;
    local = vec2((corner.x * 2.0 - 1.0) * m, corner.y * (comp + 2.0) - 1.0);
    q = A + n * local.x + d * local.y;
  } else if (kind == 6) {
    float R = 9.0 + 4.0 * seed;
    local = vec2((corner.x * 2.0 - 1.0) * 1.2, mix(-1.2, 0.5, corner.y)) * R;
    q = B + vec2(sin(uT * 0.5 + a2.y) * 1.5, sin(uT * 1.7 + a2.y * 0.21) * 0.35) + local;
    local /= R; comp = R;
  } else if (kind == 3) {
    float R = RADIUS[species] * (0.88 + 0.28 * seed);
    comp = R;
    float high = species == 3 ? 2.6 : 1.45;
    local = vec2((corner.x * 2.0 - 1.0) * 1.45, mix(-high, 1.45, corner.y)) * R;
    float turn = wind(a1.z, a2.y, uT + 0.4) * 0.045 + (seed - 0.5) * 0.35;
    mat2 G = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    q = B + G * local;
    local /= R;
  } else {
    comp = (gr * 2.6 + 2.0 + seed * 4.0) * (0.3 + 0.7 * a2.x);
    comp *= 0.75 + 0.85 * smoothstep(-0.6, 0.8, sin(B.x * 0.093) + 0.6 * sin(B.x * 0.231 + 2.0));
    // The tuft's root rests on the same smooth line the GPU draws for the ground.
    for (int i = 0; i < 16; i++) {
      float y = a1.y - 2.5 + float(i) * 0.5, v = 0.0;
      for (int k = -2; k <= 2; k++) v += texture(uField, vec2(B.x + float(k) * 1.7, y) / uGrid).r;
      if (v > 2.5) { B.y = y + 0.6; break; }
    }
    local = vec2((corner.x * 2.0 - 1.0) * 6.0, mix(2.4, -comp * 1.1, corner.y));
    q = B + local;
    local.y = -local.y;
  }
  vP = local;
  vD = vec4(float(kind), float(species), a2.x, seed);
  vec2 center = kind == 3 || kind >= 5 ? B : (A + B) * 0.5;
  vec3 l = texture(uLight, (center - vec2(0.0, kind == 5 ? 3.0 : 0.0)) / uGrid).rgb;
  vE = vec4(comp, gr, a2.w, l.g);
  vQ = vec2(wind(a1.z + comp, a2.y, uT) - wind(a1.z, a2.y, uT), a2.y);
  vLight = ambienceOf(uHour) * (0.55 + 0.45 * l.r) + vec3(1.0, 0.42, 0.10) * l.g * 1.6;
  vec2 px = q * uEsc + uOff;
  gl_Position = vec4(px.x / uScreen.x * 2.0 - 1.0, 1.0 - px.y / uScreen.y * 2.0, 0, 1);
}
