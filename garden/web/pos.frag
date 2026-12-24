uniform sampler2D uImg, uBloom;
uniform vec2 uSize, uDir;
uniform int uMode;
out vec4 color;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  if (uMode == 0) {                       // keeps only what glows
    vec4 c = texture(uImg, uv);
    color = vec4(c.rgb * c.a, 1.0);
  } else if (uMode == 1) {                // blur in one direction
    vec3 s = texture(uImg, uv).rgb * 0.227;
    s += (texture(uImg, uv + uDir * 1.385).rgb + texture(uImg, uv - uDir * 1.385).rgb) * 0.316;
    s += (texture(uImg, uv + uDir * 3.23).rgb + texture(uImg, uv - uDir * 3.23).rgb) * 0.070;
    color = vec4(s, 1.0);
  } else {
    vec3 c = texture(uImg, uv).rgb + texture(uBloom, uv).rgb * 1.15;
    vec2 v = uv - 0.5;
    c *= 1.0 - dot(v, v) * 0.45;
    c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.08);
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 90.0;
    color = vec4(c, 1.0);
  }
}
