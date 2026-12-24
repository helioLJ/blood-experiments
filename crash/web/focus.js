// Depth of field for the replay: whatever is far from the point of impact blurs.
import * as THREE from "three"
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js"

export function depth(renderer, scene, camera) {
  const target = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) })
  // The blur is computed at half resolution (a quarter of the cost) and only then
  // blended, where there is blur, over the crisp image.
  const smudge = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  const uniforms = { tDiffuse: { value: null }, tSmudge: { value: null }, tProf: { value: null }, nearby: { value: 0.2 }, farAway: { value: 900 }, focus: { value: 10 }, force: { value: 1 }, texel: { value: new THREE.Vector2() } }
  const vertexShader = `varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
  const common = /* glsl */`
    uniform sampler2D tDiffuse, tProf; uniform float nearby, farAway, focus, force; uniform vec2 texel; varying vec2 v;
    float dist(vec2 uv){ float z = texture2D(tProf, uv).x * 2.0 - 1.0; return 2.0 * nearby * farAway / (farAway + nearby - z * (farAway - nearby)); }
    // Radius of the circle of confusion, in pixels of a 900-pixel-tall screen.
    float confusion(float d){ return min(abs(1.0 - focus / d) * 16.0 * force, 14.0); }`
  const blur = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, vertexShader,
    fragmentShader: common + /* glsl */`
      void main(){
        float d0 = dist(v), c0 = confusion(d0);
        vec3 sum = texture2D(tDiffuse, v).rgb; float weight = 1.0;
        float ang = 0.0;
        for (int i = 1; i <= 32; i++) {
          ang += 2.39996;
          float r = sqrt(float(i) / 32.0) * 14.0;
          vec2 uv = v + vec2(cos(ang), sin(ang)) * r * texel;
          float d = dist(uv), c = confusion(d);
          // What is behind does not leak over what is in focus.
          if (d > d0) c = min(c, c0);
          float w = smoothstep(r - 1.5, r + 0.5, c);
          sum += texture2D(tDiffuse, uv).rgb * w; weight += w;
        }
        gl_FragColor = vec4(sum / weight, 1.0);
      }`,
  }))
  const blend = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, vertexShader,
    fragmentShader: common + /* glsl */`
      uniform sampler2D tSmudge;
      void main(){
        float t = smoothstep(0.6, 2.4, confusion(dist(v)));
        gl_FragColor = vec4(mix(texture2D(tDiffuse, v).rgb, texture2D(tSmudge, v).rgb, t), 1.0);
      }`,
  }))
  class Blur extends Pass {
    render(r, output, input) {
      uniforms.tDiffuse.value = input.texture
      r.setRenderTarget(smudge); blur.render(r)
      uniforms.tSmudge.value = smudge.texture
      r.setRenderTarget(this.renderToScreen ? null : output); blend.render(r)
    }
  }
  const pass = new Blur()
  pass.enabled = false
  const solid = new THREE.MeshBasicMaterial()
  return {
    pass,
    size(w, h) {
      target.setSize(w >> 1, h >> 1)
      smudge.setSize(w >> 1, h >> 1)
      uniforms.texel.value.set(1 / h * (h / 900) / (w / h), 1 / 900)
    },
    /** Draws only the depth of the solids (smoke, fire and sparks are left out). */
    measure(distance, force, transparents) {
      uniforms.focus.value = distance; uniforms.force.value = force
      uniforms.nearby.value = camera.near; uniforms.farAway.value = camera.far
      for (const o of transparents) o.visible = false
      scene.overrideMaterial = solid
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      scene.overrideMaterial = null
      for (const o of transparents) o.visible = true
      uniforms.tProf.value = target.depthTexture
    },
  }
}
