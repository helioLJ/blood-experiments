#version 300 es
layout(location = 0) in vec4 aPos;     // x, y, previous x, previous y
layout(location = 1) in float aLife;
uniform sampler2D uInk;
uniform vec2 uGrid, uVis;
uniform float uTail, uPx, uAlpha, uTime;
uniform int uMode;
out vec4 vColor;
void main() {
  vec2 now = mix(aPos.zw, aPos.xy, uAlpha);
  vec2 p = (gl_VertexID % 2 == 1 && uTail > 0.5) ? now - (aPos.xy - aPos.zw) * (uMode == 1 ? 1.6 : 2.2) : now;
  vec4 td = texture(uInk, (p + 0.5) / uGrid);
  vec3 t = td.rgb;
  float m = max(t.r, max(t.g, t.b));
  vec3 tone = mix(vec3(0.55, 0.65, 0.9), t / (m + 1e-4), smoothstep(0.02, 0.4, m));
  float lit = smoothstep(0.02, 0.8, m);
  float fade = smoothstep(0.0, 0.25, aLife) * smoothstep(1.0, 0.85, aLife);
  float luck = fract(float(gl_InstanceID) * 0.618034);
  // Discreet dust: the ink is the star.
  vec3 light = tone * (0.025 + 0.14 * lit);
  float size = (1.6 + 1.6 * luck * luck) * uPx;
  if (uMode == 3) light = tone * (0.05 + 0.3 * lit) + 0.03;
  if (uMode == 1) {
    // Embers: bright at birth, redder as they rise, flickering.
    float blink = 0.6 + 0.4 * sin(uTime * 14.0 + float(gl_InstanceID));
    light = luck > 0.88 ? mix(vec3(1.0, 0.18, 0.02), vec3(2.6, 1.5, 0.4), smoothstep(0.3, 0.9, aLife)) * blink : vec3(0.0);
    fade = smoothstep(0.02, 0.2, aLife);
    size = (2.0 + 4.0 * luck * luck * luck) * uPx;
  }
  if (uMode == 5) {
    light = mix(vec3(0.3, 0.38, 0.7), t / (m + 1e-4) * 0.8 + 0.2, lit) * (0.1 + lit * 0.5) * (luck > 0.93 ? 3.0 : 0.6);
    size = (1.5 + 4.0 * pow(luck, 6.0)) * uPx;
  }
  vColor = vec4(light * fade, 1.0);
  vec2 n = (p - 0.5) / uVis;
  gl_Position = vec4(n.x * 2.0 - 1.0, 1.0 - n.y * 2.0, 0, 1);
  gl_PointSize = size;
}
