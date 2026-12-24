layout(location = 0) in vec4 a;    // x, y, phase, kind
uniform vec2 uScreen, uOff;
uniform float uEsc, uT, uHour, uCloudy;
out vec4 vC;
out vec2 vB;
void main() {
  float day = dayOf(uHour);
  vec2 p = a.xy;
  float blink = pow(0.5 + 0.5 * sin(uT * (1.3 + fract(a.z)) + a.z * 17.0), 2.0);
  vC = vec4(vec3(0.82, 1.0, 0.36), (1.0 - day) * (0.25 + 0.75 * blink));
  gl_PointSize = uEsc * 8.0;
  // By day, some of these same points are butterflies.
  float butterfly = step(0.5, day) * step(a.w, 0.5) * step(fract(a.z * 0.77), 0.2) * (1.0 - uCloudy);
  if (day > 0.5) vC.a = 0.0;
  if (butterfly > 0.5) {
    p.y += sin(uT * 3.0 + a.z * 9.0) * 2.2 - 12.0;
    p.x += sin(uT * 1.1 + a.z * 4.0) * 5.0;
    float k = fract(a.z * 3.7);
    vC = vec4(k < 0.33 ? vec3(1.0, 0.64, 0.12) : k < 0.66 ? vec3(0.95, 0.93, 1.0) : vec3(0.93, 0.18, 0.30), 1.0);
    gl_PointSize = uEsc * 11.0;
  }
  vB = vec2(butterfly, abs(sin(uT * 9.0 + a.z * 13.0)));
  vec2 px = p * uEsc + uOff;
  gl_Position = vec4(px.x / uScreen.x * 2.0 - 1.0, 1.0 - px.y / uScreen.y * 2.0, 0, 1);
}
