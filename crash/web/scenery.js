// The stage: late afternoon sky, wet reflecting asphalt, lampposts, city and neon.
import * as THREE from "three"

const SKY = /* glsl */`
  vec3 sky(vec3 d) {
    float h = d.y;
    vec3 c = mix(vec3(1.15, 0.42, 0.16), vec3(0.26, 0.1, 0.27), smoothstep(0.0, 0.13, h));
    c = mix(c, vec3(0.085, 0.11, 0.3), smoothstep(0.09, 0.36, h));
    c = mix(c, vec3(0.018, 0.03, 0.09), smoothstep(0.32, 0.9, h));
    float sun = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(-0.8, 0.0, -0.6))), 0.0);
    c += vec3(1.0, 0.42, 0.12) * pow(sun, 7.0) * exp(-abs(h) * 11.0) * 0.9;
    c *= mix(1.0, 0.45 + 0.55 * sun, exp(-abs(h) * 5.0));
    return h < 0.0 ? mix(c * 0.4, vec3(0.012, 0.012, 0.018), smoothstep(0.0, -0.25, h)) : c;
  }`

function meshSky() {
  return new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 d; ${SKY}
      float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main(){
        vec3 n = normalize(d); vec3 c = sky(n);
        vec3 q = n * 260.0; float e = h13(floor(q));
        c += step(0.9965, e) * smoothstep(0.5, 0.1, length(fract(q) - 0.5)) * smoothstep(0.12, 0.5, n.y) * vec3(0.5, 0.6, 0.8);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }))
}

function environmentMap(renderer) {
  const scene = new THREE.Scene()
  scene.add(meshSky())
  const panel = (color, force, w, h, x, y, z) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(force), side: THREE.DoubleSide }))
    p.position.set(x, y, z); p.lookAt(0, 0, 0); scene.add(p)
  }
  panel(0xfff1dd, 3.2, 16, 5, 4, 18, 6)
  panel(0xaecbff, 1.6, 26, 3, -10, 14, -12)
  panel(0xff2444, 5, 20, 1.3, -24, 4, 6)
  panel(0x24d5ff, 3.5, 16, 1.0, 22, 6, -10)
  panel(0xffb060, 6, 3, 3, 14, 9, 14)
  panel(0xffb060, 6, 2.5, 2.5, -15, 9, 15)
  panel(0xffc890, 2.2, 40, 1.4, 6, 2, 26)
  const pm = new THREE.PMREMGenerator(renderer)
  const t = pm.fromScene(scene, 0.015).texture
  pm.dispose()
  return t
}

const POSTS = [[-9.5, -9.5], [9.5, 9.5], [9.5, -9.5], [-9.5, 9.5], [-30, 9.5], [30, -9.5], [9.5, -30], [-9.5, 30]]

function ground(reflection, matrixOf) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, envMapIntensity: 0.12 })
  mat.onBeforeCompile = s => {
    s.uniforms.uReflection = { value: reflection }
    s.uniforms.uMatrix = { value: matrixOf }
    s.uniforms.uPosts = { value: POSTS.map(p => new THREE.Vector2(...p)) }
    s.vertexShader = `varying vec3 vWorld;\n` + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWorld = (modelMatrix * vec4(position, 1.0)).xyz;")
    s.fragmentShader = `
      uniform sampler2D uReflection; uniform mat4 uMatrix; uniform vec2 uPosts[8]; varying vec3 vWorld;
      float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float rz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ return rz(p) * 0.55 + rz(p * 2.13) * 0.3 + rz(p * 4.7) * 0.15; }
      float line(float d, float halfWidth){ float a = fwidth(d) * 0.9 + 0.002; return 1.0 - smoothstep(halfWidth - a, halfWidth + a, abs(d)); }
      float wet; float ink;
      vec3 asphalt(vec2 p) {
        float streetX = step(abs(p.y), 7.0), streetZ = step(abs(p.x), 7.0), street = max(streetX, streetZ);
        float thin = 1.0 - smoothstep(0.01, 0.06, fwidth(p.x));
        float grain = mix(0.5, h21(floor(p * 38.0)), thin);
        vec3 c = vec3(0.021, 0.022, 0.026) * (0.55 + 0.9 * grain) * (0.75 + 0.5 * fbm(p * 0.7));
        if (street < 0.5) {
          vec2 g = abs(fract(p * 0.7) - 0.5);
          c = vec3(0.055, 0.054, 0.058) * (0.8 + 0.35 * fbm(p * 1.3)) * (1.0 - 0.45 * step(0.475, max(g.x, g.y)) * thin);
          c = mix(c, vec3(0.16), max(line(abs(p.x) - 7.12, 0.12) * step(7.0, abs(p.y)), line(abs(p.y) - 7.12, 0.12) * step(7.0, abs(p.x))));
        }
        float fx = streetX * step(12.4, abs(p.x)), fz = streetZ * step(12.4, abs(p.y));
        float yellowInk = fx * line(abs(p.y) - 0.14, 0.055) + fz * line(abs(p.x) - 0.14, 0.055);
        float br = fx * line(abs(p.y) - 6.45, 0.07) + fz * line(abs(p.x) - 6.45, 0.07);
        br += streetX * line(abs(p.x) - 9.4, 1.35) * line(fract(p.y * 0.8) - 0.5, 0.26) * step(abs(p.y), 6.2);
        br += streetZ * line(abs(p.y) - 9.4, 1.35) * line(fract(p.x * 0.8) - 0.5, 0.26) * step(abs(p.x), 6.2);
        br += streetX * line(abs(p.x) - 11.7, 0.18) * step(0.0, -p.x * p.y) * step(abs(p.y), 6.4);
        br += streetZ * line(abs(p.y) - 11.7, 0.18) * step(0.0, p.x * p.y) * step(abs(p.x), 6.4);
        float spent = 0.45 + 0.55 * smoothstep(0.25, 0.65, fbm(p * 2.2));
        ink = clamp(br + yellowInk, 0.0, 1.0) * spent;
        c = mix(c, vec3(0.34, 0.34, 0.36), clamp(br, 0.0, 1.0) * spent);
        c = mix(c, vec3(0.42, 0.24, 0.015), clamp(yellowInk, 0.0, 1.0) * spent);
        float puddle = smoothstep(0.63, 0.83, fbm(p * 0.23 + 3.1) + (rz(p * 1.4) - 0.5) * 0.1);
        wet = puddle;
        return c * mix(1.0, 0.72, puddle);
      }
    ` + s.fragmentShader
      .replace("#include <map_fragment>", "diffuseColor.rgb = asphalt(vWorld.xz);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.62 - ink * 0.2, 0.17, wet);")
      .replace("#include <opaque_fragment>", `
        {
          // The pink rim light comes in at a grazing angle: on still water it became a paint blot. On the ground, its direct shine almost vanishes.
          outgoingLight -= reflectedLight.directSpecular * 0.85;
          vec4 pr = uMatrix * vec4(vWorld, 1.0);
          vec2 uv = pr.xy / pr.w;
          float wave = (1.0 - wet);
          uv += (vec2(rz(vWorld.xz * 9.0), rz(vWorld.xz * 9.0 + 7.0)) - 0.5) * 0.02 * wave;
          vec3 see = normalize(cameraPosition - vWorld);
          float fres = 0.035 + 0.965 * pow(1.0 - clamp(see.y, 0.0, 1.0), 4.0);
          float lod = mix(4.4, 0.0, wet);
          vec3 r = vec3(0.0);
          // Blur stretched vertically, like real wet asphalt.
          for (int i = -2; i <= 2; i++) r += textureLod(uReflection, uv + vec2(0.0, float(i) * mix(0.012, 0.0015, wet)), lod).rgb;
          r *= 0.2;
          // Slightly less saturated than the source: water reflects, it does not dye the ground pink.
          r = mix(vec3(dot(r, vec3(0.3, 0.55, 0.15))), r, 0.62);
          outgoingLight += r * (min(fres, 0.5) * mix(0.09, 0.34, wet) + wet * 0.008);
          vec3 lamppost = vec3(0.0);
          for (int i = 0; i < 8; i++) { vec2 d = vWorld.xz - uPosts[i] * 0.86; lamppost += vec3(1.0, 0.56, 0.24) * exp(-dot(d, d) / 30.0); }
          outgoingLight += lamppost * (diffuseColor.rgb * 1.5 + 0.002);
        }
        #include <opaque_fragment>`)
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), mat)
  m.receiveShadow = true
  return m
}

function texturePanes(seed) {
  const c = document.createElement("canvas"); c.width = 64; c.height = 128
  const g = c.getContext("2d")
  g.fillStyle = "#07070b"; g.fillRect(0, 0, 64, 128)
  let s = seed
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let y = 4; y < 124; y += 6) for (let x = 4; x < 60; x += 6) {
    if (r() > 0.22) continue
    g.fillStyle = r() < 0.7 ? `rgba(255,${170 + r() * 60 | 0},${90 + r() * 60 | 0},${0.35 + r() * 0.65})` : `rgba(120,180,255,${0.3 + r() * 0.5})`
    g.fillRect(x, y, 3.5, 3)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** The whole city in a few draw calls: nearby buildings, a middle ring and the silhouette behind. */
function city() {
  const group = new THREE.Group()
  let s = 77
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  // Windows are mapped in world meters, so they do not stretch with the building's size.
  const mats = [11, 29, 53].map(k => {
    const t = texturePanes(k)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    const m = new THREE.MeshStandardMaterial({ color: 0x0b0c12, roughness: 0.9, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.85 })
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
        vec4 wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        vEmissiveMapUv = abs(normal.y) > 0.5 ? vec2(0.0) : vec2((abs(normal.x) > 0.5 ? wp.z : wp.x) / 14.0, wp.y / 28.0);`)
    }
    return m
  })
  const slick = new THREE.MeshStandardMaterial({ color: 0x0a0a10, roughness: 1 })
  const lists = [[], [], [], [], []], o = new THREE.Object3D()
  const box = (list, x, y, z, w, h, d) => { o.position.set(x, y, z); o.scale.set(w, h, d); o.updateMatrix(); lists[list].push(o.matrix.clone()) }
  // The camera needs to know where they are, so it does not go through walls.
  const buildings = (group.userData.buildings = [])
  const building = (i, x, z, w, h) => {
    buildings.push({ x, z, halfWidth: w / 2, h })
    box(i % 3, x, h / 2, z, w, h, w)
    // Crowning: parapet, machine room and, on tall ones, an antenna with a light.
    box(3, x, h + 0.25, z, w + 0.4, 0.5, w + 0.4)
    if (r() < 0.7) box(3, x + (r() - 0.5) * w * 0.5, h + 1.4, z + (r() - 0.5) * w * 0.5, w * 0.35, 2.4, w * 0.3)
    if (h > 30 && r() < 0.6) { box(3, x, h + 4.5, z, 0.25, 8, 0.25); box(4, x, h + 8.7, z, 0.5, 0.5, 0.5) }
  }
  let i = 0
  // Restrained heights: the sunset has to show above the silhouette.
  for (const [d0, n, alt, extra] of [[62, 96, 20, 5], [92, 120, 22, 5], [128, 140, 22, 4], [178, 180, 24, 4], [240, 200, 30, 4]]) {
    for (let k = 0; k < n; k++, i++) {
      const a = k / n * Math.PI * 2 + r() * 0.03, d = d0 + r() * 20
      const x = Math.cos(a) * d, z = Math.sin(a) * d, w = 7 + r() * 9 + (d0 > 150 ? 6 : 0)
      // Only the nearby streets stay open; in the distance the buildings close the horizon.
      if (d0 < 150 && (Math.abs(x) < 9 + w / 2 || Math.abs(z) < 9 + w / 2)) continue
      building(i, x, z, w, extra + r() * r() * alt)
    }
  }
  // Small lampposts along the avenues, to give the street depth.
  for (let d = 44; d < 170; d += 18) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) for (const axis of [0, 1]) {
    const x = axis ? s1 * d : s2 * 8.4, z = axis ? s2 * 8.4 : s1 * d
    box(3, x, 3, z, 0.18, 6, 0.18)
    box(4, x, 6.1, z, 0.35, 0.16, 0.35)
  }
  const cube = new THREE.BoxGeometry(1, 1, 1)
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.8, 0.7) })
  lists.forEach((list, k) => {
    const m = new THREE.InstancedMesh(cube, k < 3 ? mats[k] : k === 3 ? slick : lamp, list.length)
    list.forEach((mm, j) => m.setMatrixAt(j, mm))
    m.frustumCulled = false
    group.add(m)
  })
  return group
}

function neon(text, sub, color, width, drop) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 320
  const g = c.getContext("2d")
  g.shadowColor = color; g.shadowBlur = 36; g.fillStyle = color; g.strokeStyle = color
  g.lineWidth = 8; g.strokeRect(24, 24, 976, 272)
  let x = 512
  if (drop) {
    g.beginPath(); g.moveTo(190, 62); g.bezierCurveTo(225, 125, 268, 160, 268, 205); g.arc(190, 205, 78, 0, Math.PI); g.bezierCurveTo(112, 160, 155, 125, 190, 62); g.fill()
    x = 620
  }
  g.textAlign = "center"; g.textBaseline = "middle"
  g.font = `900 ${sub ? 150 : 170}px 'Helvetica Neue', Impact, sans-serif`
  // Long text shrinks until it fits inside the frame.
  g.fillText(text, x, sub ? 138 : 165, 2 * Math.min(x - 60, 964 - x))
  if (sub) { g.font = "600 52px ui-monospace, Menlo, monospace"; g.fillText(sub, x, 244) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 320 / 1024),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, color: new THREE.Color(2.6, 2.6, 2.6), side: THREE.DoubleSide, fog: false, depthWrite: false }))
  return m
}

function lamppost(x, z) {
  const g = new THREE.Group()
  const iron = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.4, metalness: 0.8 })
  const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 6.4, 8), iron)
  haste.position.y = 3.2
  const dir = new THREE.Vector2(-x, -z); dir.set(Math.abs(dir.x) > 0 ? Math.sign(dir.x) : 0, Math.sign(dir.y)).normalize()
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.1), iron)
  arm.position.set(dir.x * 0.75, 6.35, dir.y * 0.75); arm.rotation.y = -Math.atan2(dir.y, dir.x)
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3, 1.4) }))
  lamp.position.set(dir.x * 1.5, 6.28, dir.y * 1.5); lamp.rotation.y = arm.rotation.y
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.8, 6.2, 24, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 v; varying vec3 n; varying vec3 o; void main(){ v = uv; vec4 p = modelViewMatrix * vec4(position,1.0); n = normalize(normalMatrix * normal); o = p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 v; varying vec3 n; varying vec3 o; void main(){ float rim = pow(abs(dot(normalize(n), normalize(-o))), 2.0); gl_FragColor = vec4(vec3(1.0,0.55,0.22) * rim * pow(max(v.y, 0.0), 2.2) * 0.05, 1.0); }`,
  }))
  cone.position.set(dir.x * 1.5, 3.15, dir.y * 1.5)
  g.add(haste, arm, lamp, cone)
  g.position.set(x, 0, z)
  return g
}

function textureStripes(a, b, n) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64
  const g = c.getContext("2d")
  g.fillStyle = a; g.fillRect(0, 0, 256, 64)
  g.fillStyle = b
  for (let i = -1; i < n; i++) { const x = i * 256 / n; g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 128 / n, 64); g.lineTo(x + 128 / n + 40, 0); g.lineTo(x + 40, 0); g.fill() }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping
  return t
}

export function assembleScenery(renderer, scene) {
  const env = environmentMap(renderer)
  scene.environment = env
  scene.environmentIntensity = 0.95
  scene.fog = new THREE.FogExp2(0x3e2142, 0.0052)
  const sky = meshSky(); scene.add(sky)

  const reflection = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const matrixOf = new THREE.Matrix4(), mirror = new THREE.PerspectiveCamera(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02)
  const floorTop = ground(reflection.texture, matrixOf); scene.add(floorTop)

  scene.add(new THREE.HemisphereLight(0x7d8ee0, 0x2a1a20, 0.75))
  const sun = new THREE.DirectionalLight(0xffa070, 3.0)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 100 })
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 4
  scene.add(sun, sun.target)
  const against = new THREE.DirectionalLight(0x6d9cff, 2.2)
  against.position.set(20, 14, 18); scene.add(against)
  const cutout = new THREE.DirectionalLight(0xff4f86, 0.9)
  cutout.position.set(14, 6, -22); scene.add(cutout)
  for (const [x, z] of POSTS.slice(0, 4)) {
    const l = new THREE.PointLight(0xffa04c, 75, 24, 1.8)
    l.position.set(x * 0.84, 6, z * 0.84); scene.add(l)
  }
  const posts = POSTS.map(([x, z]) => lamppost(x, z))
  scene.add(...posts)
  const buildings = city(); scene.add(buildings)
  const plate = (m, x, y, z) => { m.position.set(x, y, z); m.lookAt(0, y, 0); scene.add(m) }
  plate(neon("BLOOD", "CRASH LAB", "#ff1f43", 15, true), -35, 6.2, -31)
  plate(neon("IMPACT", "", "#28d6ff", 10, false), 33, 7, -34)
  plate(neon("24H", "GARAGE", "#ff9d2e", 7, false), 32, 5.5, 31)
  plate(neon("NO DRIVER", "", "#b05cff", 12, false), -31, 6, 33)

  // The scene's physical blocks and their meshes.
  const blocks = new THREE.Group(); scene.add(blocks)
  const stripes = textureStripes("#d9d9d4", "#c8102e", 6), danger = textureStripes("#f2b705", "#101014", 7)
  const concrete = new THREE.MeshStandardMaterial({ color: 0x77767a, roughness: 0.75 })
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.35, metalness: 0.85 })
  function drawBlock(x, y, z, hx, hy, hz, turn, ramp, visual) {
    const geo = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2)
    const bandMat = new THREE.MeshStandardMaterial({ map: visual === 2 ? danger : stripes, roughness: 0.55 })
    const lateral = visual === 2 ? metal : concrete
    const mats = visual === 2 ? [bandMat, bandMat, metal, metal, bandMat, bandMat] : [bandMat, bandMat, lateral, lateral, lateral, lateral]
    const m = new THREE.Mesh(geo, mats)
    m.position.set(x, y, z)
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(Math.cos(turn) * Math.cos(ramp), Math.sin(ramp), Math.sin(turn) * Math.cos(ramp)),
      new THREE.Vector3(-Math.cos(turn) * Math.sin(ramp), Math.cos(ramp), -Math.sin(turn) * Math.sin(ramp)),
      new THREE.Vector3(-Math.sin(turn), 0, Math.cos(turn))))
    m.castShadow = m.receiveShadow = true
    blocks.add(m)
  }

  let targetW = 0, targetH = 0
  return {
    env, drawBlock, buildings: buildings.userData.buildings,
    clearBlocks() { for (const m of blocks.children) m.geometry.dispose(); blocks.clear() },
    chase(p, lens) {
      // A lamppost between the lens and the action gets out of the way.
      const dx = p.x - lens.x, dz = p.z - lens.z, l2 = dx * dx + dz * dz || 1
      for (const g of posts) {
        const t = Math.max(0, Math.min(0.85, ((g.position.x - lens.x) * dx + (g.position.z - lens.z) * dz) / l2))
        g.visible = Math.hypot(g.position.x - lens.x - dx * t, g.position.z - lens.z - dz * t) > 2.4
      }
      sun.position.set(p.x - 26, 24, p.z - 12); sun.target.position.set(p.x, 0, p.z); sun.target.updateMatrixWorld()
    },
    size(w, h) {
      targetW = Math.max(256, w >> 1); targetH = Math.max(256, h >> 1)
      reflection.setSize(targetW, targetH)
    },
    /** Draws the scene mirrored in the ground for the wet asphalt to reflect. */
    reflect(camera) {
      mirror.copy(camera)
      mirror.position.y = -camera.position.y
      const target = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position)
      target.y = -target.y
      mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion); mirror.up.y *= -1
      mirror.lookAt(target)
      mirror.updateMatrixWorld()
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      matrixOf.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse)
      floorTop.visible = false
      renderer.clippingPlanes = [plane]
      renderer.setRenderTarget(reflection)
      renderer.clear()
      renderer.render(scene, mirror)
      renderer.setRenderTarget(null)
      renderer.clippingPlanes = []
      floorTop.visible = true
    },
  }
}
