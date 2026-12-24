// Blends the previous step with the current one, for screens faster than the physics.
uniform sampler2D uBefore, uNow;
uniform float uAlpha;
void main() { color = mix(texture(uBefore, v), texture(uNow, v), uAlpha); }
