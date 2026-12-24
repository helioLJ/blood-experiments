uniform float uT;
in vec2 vP;
flat in vec3 vD;
in vec3 vLight;
out vec4 color;
void main() {
  float life = vD.x, s = vD.z;
  int kind = int(vD.y);
  if (kind == 2) {                       // rising ember
    float a = smoothstep(1.0, 0.2, length(vP)) * smoothstep(0.0, 0.3, life);
    color = vec4(vec3(1.0, 0.45 + 0.4 * life, 0.1) * a, a * 0.8);
  } else if (kind == 3) {                // smoke
    float n = noise(vP * 2.2 + s * 30.0 + uT * 0.4);
    float a = smoothstep(1.0, 0.1, length(vP) + (n - 0.5) * 0.8) * smoothstep(0.0, 0.5, life) * smoothstep(1.0, 0.8, life) * 0.34;
    vec3 c = mix(vec3(0.10, 0.09, 0.11), vec3(0.27, 0.25, 0.27), vLight.g);
    color = vec4(c * a, a);
  } else {                               // splash
    float a = smoothstep(1.0, 0.3, length(vP)) * smoothstep(0.0, 0.4, life);
    color = vec4(vec3(0.66, 0.86, 1.0) * (0.45 + 0.55 * vLight.g) * a, a * 0.9) * 0.9;
  }
}
