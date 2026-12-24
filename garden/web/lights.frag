in vec4 vC;
in vec2 vB;
out vec4 color;
void main() {
  if (vB.x > 0.5) {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    vec2 q = vec2(abs(p.x) / (0.25 + 0.75 * vB.y), p.y);        // the wings flap
    float wing = min(length((q - vec2(0.40, -0.22)) * vec2(1.0, 1.15)) - 0.42, length(q - vec2(0.27, 0.30)) - 0.27);
    float a = smoothstep(0.06, -0.04, wing);
    vec3 c = mix(vC.rgb * 0.45, vC.rgb, smoothstep(-0.02, -0.14, wing));
    float body = smoothstep(0.09, 0.05, length(p * vec2(1.0, 0.17)));
    c = mix(c, vec3(0.12, 0.07, 0.07), body);
    a = max(a, body);
    color = vec4(c * a, a);
    return;
  }
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (smoothstep(0.22, 0.05, d) + exp(-d * d * 7.0) * 0.35) * vC.a * smoothstep(1.0, 0.6, d);
  color = vec4(vC.rgb * a, a);
}
