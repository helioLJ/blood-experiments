layout(location = 0) in vec4 a0;   // x, y, vx, vy
layout(location = 1) in vec2 a1;   // life, kind
uniform vec2 uScreen, uOff;
uniform float uEsc, uT, uHour;
out vec2 vP;
flat out vec3 vD;      // life, kind, seed
out vec3 vLight;
void main() {
  float life = a1.x, kind = a1.y;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float s = fract(float(gl_InstanceID) * 0.6180339);
  vec2 size = kind < 2.5 ? vec2(0.75, 0.75)
           : kind < 3.5 ? vec2(1.0) * (3.0 + 10.0 * (1.0 - life))
           : vec2(0.65, 0.9);
  vec2 q = a0.xy + 0.5 + corner * size;
  if (life <= 0.0) q = vec2(-100.0);
  vP = corner; vD = vec3(life, kind, s);
  vLight = ambienceOf(uHour);
  vec2 px = q * uEsc + uOff;
  gl_Position = vec4(px.x / uScreen.x * 2.0 - 1.0, 1.0 - px.y / uScreen.y * 2.0, 0, 1);
}
