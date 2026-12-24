#version 300 es
// The furniture around the keys: the dark lid, the red felt and the bottom rail, which mirrors.
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec2 size;
uniform float keyboardY, keyH, c0, width;
uniform sampler2D lights;
void main() {
  vec2 p = vec2(uv.x * size.x, (1.0 - uv.y) * size.y);
  vec3 light = vec3(0.0);
  for (int i = -3; i <= 3; i++) light += texture(lights, vec2(c0 + p.x / width + float(i) * 0.006, 0.5)).rgb * (1.0 - abs(float(i)) / 4.0);
  light /= 4.0;
  float up = keyboardY - p.y;
  float low = p.y - (keyboardY + keyH);
  vec3 c = vec3(0.0); float a = 0.0;
  if (up >= 0.0 && up < 7.0) {            // felt
    c = vec3(0.24, 0.004, 0.025) * (0.5 + 0.5 * smoothstep(0.0, 4.0, 7.0 - up));
    c += light * 0.7; a = 1.0;
  } else if (up >= 7.0 && up < 13.0) {    // lid trim
    c = vec3(0.012, 0.010, 0.014) + vec3(0.09, 0.07, 0.09) * smoothstep(1.3, 0.0, abs(up - 11.5));
    c += light * 0.25 * (13.0 - up) / 6.0; a = 1.0;
  } else if (up >= 13.0 && up < 60.0) {   // flash where the notes land
    c = light * 0.33 * exp(-(up - 13.0) / 13.0);
  } else if (low >= 0.0) {                  // lacquered wood rail
    c = vec3(0.010, 0.008, 0.012) + light * 0.28 * exp(-low / 9.0);
    c += vec3(0.05, 0.04, 0.05) * smoothstep(1.5, 0.0, abs(low - 2.0));
    a = 1.0;
  } else if (up < 0.0) {                    // opaque bed under the keys: the gaps do not show the background
    c = vec3(0.010, 0.008, 0.012) + light * 0.05;
    a = 1.0;
  } else discard;
  color = vec4(c, a);
}
