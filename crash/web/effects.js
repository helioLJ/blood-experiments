// Sparks, smoke, fire, layered fireball, shock wave, shards and marks.
import * as THREE from "three"

const R = (a = -1, b = 1) => a + Math.random() * (b - a)
// Half added, half blended over: it glows without turning into a white blur when it piles up.
const PREMULTIPLIED = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }

function texturePuff() {
  const S = 256, c = document.createElement("canvas"); c.width = c.height = S
  const g = c.getContext("2d"), img = g.createImageData(S, S)
  const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), f = t => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi)
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = x / S * 2 - 1, py = y / S * 2 - 1
    const f = n(x / 34, y / 34) * 0.55 + n(x / 15 + 9, y / 15) * 0.3 + n(x / 7, y / 7 + 5) * 0.15
    const d = Math.hypot(px, py) + (f - 0.5) * 0.85
    const rim = Math.max(0, Math.min(1, (1 - Math.hypot(px, py)) / 0.3))
    const a = Math.max(0, Math.min(1, (0.95 - d) / 0.6)) * rim
    const i = (y * S + x) * 4
    img.data[i] = f * 255; img.data[i + 1] = n(x / 24 + 3, y / 24 + 8) * 255; img.data[i + 2] = 0; img.data[i + 3] = a * a * (3 - 2 * a) * 255
  }
  g.putImageData(img, 0, 0)
  return new THREE.CanvasTexture(c)
}

/** A cloud of camera-facing cards (smoke or fire). */
function cloud(max, texture, additive) {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  const atr = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a }
  const where = atr("where", 3), datum = atr("datum", 4), color = atr("color", 3)
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: texture }, flash: { value: new THREE.Vector4(0, -100, 0, 0) }, fires: { value: [0, 1, 2].map(() => new THREE.Vector4(0, -100, 0, 0)) } },
    transparent: true, depthWrite: false, ...(additive ? PREMULTIPLIED : {}),
    vertexShader: /* glsl */`
      attribute vec3 where; attribute vec4 datum; attribute vec3 color;
      varying vec2 vUv; varying vec2 vQ; varying vec3 vColor; varying float vA; varying float vY; varying float vT; varying vec3 vWorld;
      #include <clipping_planes_pars_vertex>
      void main(){
        float c = cos(datum.y), s = sin(datum.y);
        vec2 q = mat2(c, s, -s, c) * position.xy;
        vec4 mvPosition = viewMatrix * vec4(where, 1.0);
        mvPosition.xy += q * datum.x;
        vUv = position.xy * 0.5 + 0.5; vQ = q; vColor = color; vA = datum.z; vT = datum.w; vWorld = where;
        vY = where.y + (vec4(q * datum.x, 0.0, 0.0) * viewMatrix).y;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform vec4 flash; uniform vec4 fires[3];
      varying vec2 vQ; varying vec2 vUv; varying vec3 vColor; varying float vA; varying float vY; varying float vT; varying vec3 vWorld;
      #include <clipping_planes_pars_fragment>
      void main(){
        #include <clipping_planes_fragment>
        vec4 t = texture2D(map, vUv);
        float a = t.a * vA * smoothstep(-0.05, 0.55, vY);
        ${additive ? `
        float hot = smoothstep(0.25, 0.8, t.r) ;
        gl_FragColor = vec4(vColor * (0.18 + 1.45 * hot * hot) * a, a * 0.82);` : `
        // Each tuft is shaded like a ball: cold sky on top, warm fire below.
        float high = clamp(vQ.y * 0.8 + (t.g - 0.5) * 1.3, -1.0, 1.0);
        vec3 c = vColor * (0.75 + 1.3 * max(high, 0.0) + 0.7 * t.r) + vec3(0.012, 0.014, 0.024) * max(high, 0.0);
        float low = 0.18 + 0.82 * smoothstep(0.35, -0.75, high);
        vec3 d = vWorld - flash.xyz;
        c += vec3(1.0, 0.4, 0.1) * flash.w / (6.0 + dot(d, d)) * low;
        for (int i = 0; i < 3; i++) { vec3 e = vWorld - fires[i].xyz; c += vec3(0.85, 0.24, 0.035) * fires[i].w * low * low / (1.0 + dot(e, e) * 0.55); }
        a *= smoothstep(0.0, 0.5, t.a * (0.45 + t.r));
        gl_FragColor = vec4(c, a);`}
      }`,
    clipping: true,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = additive ? 12 : 10
  const p = []
  return {
    mesh, mat, p,
    put(o) { if (p.length >= max) p.shift(); p.push(o) },
    walk(dt, paint) {
      let n = 0
      for (let i = p.length - 1; i >= 0; i--) {
        const q = p[i]
        q.t += dt
        if (q.t >= q.life) { p[i] = p[p.length - 1]; p.pop() }
      }
      for (const q of p) {
        const k = Math.exp(-q.brake * dt)
        q.vx *= k; q.vy = q.vy * k + q.rise * dt; q.vz *= k
        q.x += q.vx * dt; q.y = Math.max(0.12, q.y + q.vy * dt); q.z += q.vz * dt
        q.r += q.turn * dt
        const f = q.t / q.life
        where.array[n * 3] = q.x; where.array[n * 3 + 1] = q.y; where.array[n * 3 + 2] = q.z
        const size = q.s0 + (q.s1 - q.s0) * (1 - (1 - f) ** 2.4)
        datum.array[n * 4] = size; datum.array[n * 4 + 1] = q.r; datum.array[n * 4 + 3] = f
        datum.array[n * 4 + 2] = paint(q, f, color.array, n * 3)
        n++
      }
      geo.instanceCount = n
      where.needsUpdate = datum.needsUpdate = color.needsUpdate = true
    },
  }
}

/** Sparks: glowing streaks stretched along their motion. */
function sparker(max) {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  const atr = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a }
  const from = atr("from", 3), to = atr("to", 3), color = atr("color", 3)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, clipping: true,
    vertexShader: /* glsl */`
      attribute vec3 from; attribute vec3 to; attribute vec3 color; varying vec3 vColor; varying vec2 v;
      #include <clipping_planes_pars_vertex>
      void main(){
        vec4 a = viewMatrix * vec4(from, 1.0), b = viewMatrix * vec4(to, 1.0);
        vec2 d = b.xy - a.xy; float l = length(d); vec2 n = l > 1e-4 ? vec2(-d.y, d.x) / l : vec2(0.0, 1.0);
        vec4 mvPosition = mix(a, b, position.x);
        mvPosition.xy += n * position.y * 0.014;
        vColor = color; v = position.xy;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor; varying vec2 v;
      #include <clipping_planes_pars_fragment>
      void main(){
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(vColor * (1.0 - abs(v.y)) * (1.0 - v.x * 0.7), 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 13
  const p = []
  return {
    mesh, p,
    put(o) { if (p.length >= max) p.shift(); p.push(o) },
    walk(dt) {
      for (let i = p.length - 1; i >= 0; i--) { p[i].t += dt; if (p[i].t >= p[i].life) { p[i] = p[p.length - 1]; p.pop() } }
      let n = 0
      for (const q of p) {
        q.vy -= 9.8 * dt
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt
        if (q.y < 0.02) { q.y = 0.02; q.vy = Math.abs(q.vy) * 0.42; q.vx *= 0.7; q.vz *= 0.7 }
        const f = 1 - q.t / q.life
        from.array.set([q.x, q.y, q.z], n * 3)
        to.array.set([q.x - q.vx * 0.028, q.y - q.vy * 0.028, q.z - q.vz * 0.028], n * 3)
        color.array.set([6 * f, 2.8 * f * f + 0.2 * f, 0.9 * f * f * f], n * 3)
        n++
      }
      geo.instanceCount = n
      from.needsUpdate = to.needsUpdate = color.needsUpdate = true
    },
  }
}

/** Solid shards (glass and debris) that bounce and stay on the ground. */
function shards(max, geo, mat, shadow) {
  const mesh = new THREE.InstancedMesh(geo, mat, max)
  mesh.frustumCulled = false; mesh.count = 0; mesh.castShadow = shadow
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const p = [], o = new THREE.Object3D()
  return {
    mesh, p,
    put(c) { if (p.length >= max) p.shift(); p.push(c) },
    walk(dt) {
      let n = 0
      for (const q of p) {
        if (q.alive && dt > 0) {
          q.vy -= 9.8 * dt
          q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt
          q.rx += q.wx * dt; q.rz += q.wz * dt
          if (q.y < q.h) {
            q.y = q.h; q.vy = Math.abs(q.vy) * 0.28; q.vx *= 0.62; q.vz *= 0.62; q.wx *= 0.5; q.wz *= 0.5
            if (Math.abs(q.vy) < 0.3 && Math.hypot(q.vx, q.vz) < 0.2) { q.alive = false; q.rx = 0; q.rz = 0 }
          }
        }
        o.position.set(q.x, q.y, q.z); o.rotation.set(q.rx, q.ry, q.rz); o.scale.set(q.sx, q.sy, q.sz)
        o.updateMatrix()
        mesh.setMatrixAt(n++, o.matrix)
      }
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

/** Repeatable noise, baked once: cheap for flames and smoke. */
function textureNoise() {
  const S = 256, d = new Uint8Array(S * S * 4)
  const h = (x, y, n) => { const v = Math.sin((x % n) * 127.1 + (y % n) * 311.7 + n) * 43758.5453; return v - Math.floor(v) }
  const oit = (x, y, n) => {
    const fx = x / S * n, fy = y / S * n, xi = Math.floor(fx), yi = Math.floor(fy), f = t => t * t * (3 - 2 * t), u = f(fx - xi), v = f(fy - yi)
    return (h(xi, yi, n) * (1 - u) + h(xi + 1, yi, n) * u) * (1 - v) + (h(xi, yi + 1, n) * (1 - u) + h(xi + 1, yi + 1, n) * u) * v
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = 0.5 + ((oit(x, y, 8) * 0.55 + oit(x, y, 16) * 0.3 + oit(x, y, 32) * 0.15) - 0.5) * 1.5
    d[(y * S + x) * 4] = Math.max(0, Math.min(255, v * 255)); d[(y * S + x) * 4 + 3] = 255
  }
  const t = new THREE.DataTexture(d, S, S)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true
  return t
}

/**
 * The fire: columns with wide bases, tied to points on the bodywork and overlapping. Each one
 * is placed again every frame (nothing is born and flies off), so there is never a loose flame in the air.
 */
function blaze(max, noise) {
  const geo = new THREE.InstancedBufferGeometry()
  const pos = []
  for (let i = 0; i <= 5; i++) pos.push(-1, i / 5, 0, 1, i / 5, 0)
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(Array.from({ length: 5 }, (_, i) => [0, 1, 3, 0, 3, 2].map(k => i * 2 + k)).flat())
  const atr = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a }
  const pe = atr("pe", 3), dim = atr("dim", 4), wind = atr("wind", 2)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, clipping: true, ...PREMULTIPLIED,
    uniforms: { time: { value: 0 }, noise: { value: noise } },
    vertexShader: /* glsl */`
      attribute vec3 pe; attribute vec4 dim; attribute vec2 wind; varying vec2 v; varying vec4 d;
      #include <clipping_planes_pars_vertex>
      void main(){
        v = position.xy; d = dim;
        vec3 see = cameraPosition - pe;
        vec3 side = normalize(vec3(see.z, 0.0, -see.x) + 1e-5);
        vec3 p = pe + side * position.x * dim.x * 0.5 + vec3(0.0, position.y * dim.y, 0.0);
        // The wind of motion lays the fire down; a finger's width toward the lens keeps it from sinking into the body.
        p.xz -= wind * position.y * position.y * dim.y * 0.09;
        p += normalize(see) * 0.28;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float time; uniform sampler2D noise; varying vec2 v; varying vec4 d;
      #include <clipping_planes_pars_fragment>
      void main(){
        #include <clipping_planes_fragment>
        float y = v.y;
        vec2 m = vec2(v.x * d.x * 0.5, y * d.y);
        float n1 = texture2D(noise, m * vec2(0.34, 0.22) + vec2(d.z, d.z * 3.0 - time * 0.55)).r;
        float n2 = texture2D(noise, m * vec2(0.9, 0.6) + vec2(-d.z * 5.0, -time * 1.35)).r;
        float x = v.x + (n1 - 0.5) * 1.3 * y + (n2 - 0.5) * 0.6 * y;
        float width = mix(1.0, 0.3, y);
        float f = (1.0 - x * x / (width * width)) * (1.0 - y * 0.8) + (n1 * 0.55 + n2 * 0.45 - 0.5) * 2.1 * (0.25 + y);
        float a = smoothstep(0.08, 0.6, f) * smoothstep(0.0, 0.16, y) * smoothstep(1.0, 0.6, y) * smoothstep(1.0, 0.7, abs(v.x)) * d.w;
        float heat = clamp(f * (1.05 - y) * (0.55 + n2), 0.0, 1.0);
        vec3 c = mix(vec3(0.42, 0.02, 0.0), vec3(1.5, 0.36, 0.012), smoothstep(0.08, 0.42, heat));
        c = mix(c, vec3(2.3, 1.15, 0.2), smoothstep(0.45, 0.9, heat));
        gl_FragColor = vec4(c * a * 0.78, a * 0.5);
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 12
  let n = 0
  return {
    mesh,
    put(x, y, z, width, alt, seed, force, vx, vz) {
      if (n >= max) return
      pe.array[n * 3] = x; pe.array[n * 3 + 1] = y; pe.array[n * 3 + 2] = z
      dim.array.set([width, alt, seed, force], n * 4)
      wind.array[n * 2] = vx; wind.array[n * 2 + 1] = vz
      n++
    },
    clear() { n = 0; geo.instanceCount = 0 },
    walk(dt) {
      if (dt <= 0) return
      mat.uniforms.time.value += dt
      geo.instanceCount = n
      pe.needsUpdate = dim.needsUpdate = wind.needsUpdate = true
      n = 0
    },
  }
}

export function assembleEffects(scene) {
  const puff = texturePuff()
  const smoke = cloud(1400, puff, false), fire = cloud(900, puff, true)
  const sparks = sparker(2400)
  const tri = new THREE.BufferGeometry()
  tri.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -1, 0.9, 0, 0.6, -0.7, 0, 0.5], 3))
  tri.computeVertexNormals()
  const glass = shards(1600, tri, new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, metalness: 0.4, roughness: 0.05, transparent: true, opacity: 0.75, side: THREE.DoubleSide, emissive: 0x35606e, emissiveIntensity: 0.6, envMapIntensity: 3 }), false)
  const splinter = new THREE.TetrahedronGeometry(0.75)
  splinter.attributes.position.array.forEach((v, i, a) => (a[i] = v * (0.55 + ((i * 37) % 11) / 11)))
  const debris = shards(500, splinter, new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.5, metalness: 0.7 }), true)

  // Tire marks: a ring-buffer ribbon.
  const MARKS = 2400
  const mPos = new Float32Array(MARKS * 12), mA = new Float32Array(MARKS * 4)
  const mGeo = new THREE.BufferGeometry()
  mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3).setUsage(THREE.DynamicDrawUsage))
  mGeo.setAttribute("a", new THREE.BufferAttribute(mA, 1).setUsage(THREE.DynamicDrawUsage))
  mGeo.setIndex(Array.from({ length: MARKS }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 4 + k)).flat())
  const marks = new THREE.Mesh(mGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
    vertexShader: `attribute float a; varying float va; void main(){ va = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying float va; void main(){ gl_FragColor = vec4(0.004, 0.004, 0.005, va); }`,
  }))
  marks.frustumCulled = false; marks.renderOrder = 2
  let nextOneMark = 0
  const trails = new Map()

  // Scorch marks.
  const blotTex = puff
  const blots = []
  const blotGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const blotMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: null, map: blotTex, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })

  const burner = blaze(420, textureNoise())
  scene.add(burner.mesh)
  // Two flickering lights for burning cars (a fixed number, so nothing recompiles).
  const lumes = [0, 1].map(() => { const l = new THREE.PointLight(0xff7a22, 0, 16, 1.6); scene.add(l); return { l, force: 0 } })
  // Fuel puddles under whoever is leaking.
  const puddles = new Map()
  const puddleGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x07040a, transparent: true, roughness: 0.02, metalness: 0.9, envMapIntensity: 2.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 })
  puddleMat.map = puff
  puddleMat.onBeforeCompile = s => {
    // Only the texture's alpha matters; its colors are noise.
    s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "diffuseColor.a *= smoothstep(0.02, 0.35, texture2D(map, vMapUv).a);")
  }

  // Fireballs, shock waves and flashes.
  const ballMat = () => new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, force: { value: 0 } }, transparent: true, depthWrite: false, ...PREMULTIPLIED,
    vertexShader: /* glsl */`
      uniform float t; varying float vN; varying vec3 n; varying vec3 o;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      float r(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        float a = r(position * 2.4 + vec3(0.0, -t * 2.0, 0.0)) * 0.65 + r(position * 5.5 - vec3(t * 3.0)) * 0.35;
        vN = a; vec4 p = modelViewMatrix * vec4(position * (0.6 + a * 0.85), 1.0);
        n = normalize(normalMatrix * normal); o = p.xyz; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform float force; varying float vN; varying vec3 n; varying vec3 o;
      void main(){
        float f = pow(abs(dot(normalize(n), normalize(-o))), 2.8) * 1.4;
        float q = smoothstep(0.28, 0.72, vN);
        vec3 c = mix(vec3(0.22, 0.012, 0.002), vec3(2.6, 0.72, 0.05), q) + vec3(2.2, 1.6, 0.5) * pow(q, 5.0);
        float a = min(1.0, f * force);
        gl_FragColor = vec4(c * a, a * 0.85);
      }`,
  })
  const balls = []
  const sphere = new THREE.IcosahedronGeometry(1, 12)
  const waveRing = new THREE.RingGeometry(0.92, 1, 80).rotateX(-Math.PI / 2)
  const waves = []
  const lights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff8a2a, 0, 40, 1.6); scene.add(l); return { l, peak: 0, t: 0, fire: false } })
  const ephemeral = new THREE.Group() // fireballs and shock waves
  scene.add(marks, debris.mesh, glass.mesh, smoke.mesh, fire.mesh, sparks.mesh, ephemeral)

  const api = {
    /** Everything that must not count for depth of field. */
    transparents: [ephemeral, smoke.mesh, fire.mesh, sparks.mesh, burner.mesh, marks],
    spark(x, y, z, vx, vy, vz, n, scatter) {
      for (let i = 0; i < n; i++) sparks.put({ x, y, z, vx: vx * R(0.3, 1.1) + R() * scatter, vy: vy + R(0, 1) * scatter * 0.8, vz: vz * R(0.3, 1.1) + R() * scatter, t: 0, life: R(0.18, 0.75) })
    },
    shard(x, y, z, vx, vz, n) {
      for (let i = 0; i < n; i++) {
        const s = R(0.012, 0.05)
        glass.put({ x: x + R() * 0.35, y: y + R() * 0.2, z: z + R() * 0.35, vx: vx * R(0.4, 1.1) + R() * 2.6, vy: R(-0.5, 3.4), vz: vz * R(0.4, 1.1) + R() * 2.6, rx: R(0, 6), ry: R(0, 6), rz: R(0, 6), wx: R() * 14, wz: R() * 14, sx: s, sy: s, sz: s, h: 0.012, alive: true })
      }
    },
    rubble(x, y, z, n, force) {
      for (let i = 0; i < n; i++) {
        const s = R(0.02, 0.11)
        debris.put({ x: x + R() * 0.5, y: y + R(0, 0.3), z: z + R() * 0.5, vx: R() * force, vy: R(0, force), vz: R() * force, rx: R(0, 6), ry: R(0, 6), rz: R(0, 6), wx: R() * 12, wz: R() * 12, sx: s * R(0.5, 2.4), sy: s * 0.3, sz: s, h: s * 0.16, alive: true })
      }
    },
    dust(x, y, z, vx, vz, n, size = 1, bright = 0.16, alpha = 0.3) {
      for (let i = 0; i < n; i++) smoke.put({ x: x + R() * 0.25, y: y + R() * 0.15, z: z + R() * 0.25, vx: vx * R(0.1, 0.5) + R() * 1.1, vy: R(0, 0.9), vz: vz * R(0.1, 0.5) + R() * 1.1, rise: 0.25, brake: 1.6, s0: 0.12 * size, s1: R(0.7, 1.5) * size, r: R(0, 6), turn: R() * 0.7, t: 0, life: R(0.7, 1.9), bright, alpha, hot: 0 })
    },
    /** One column of fire this frame, with its base at (x, y, z). */
    flame(x, y, z, width, alt, seed, force, vx = 0, vz = 0) { burner.put(x, y, z, width, alt, seed, force, vx, vz) },
    /** Light and brightness in the smoke of a burning car (`i` from 0 to 2). */
    lume(i, x, y, z, force) {
      smoke.mat.uniforms.fires.value[i].set(x, y, z, force)
      const s = lumes[i]
      if (s) { s.l.position.set(x, y + 0.9, z); s.force = force }
    },
    /** A puddle that grows while the tank leaks. */
    puddle(id, x, z, dt) {
      let p = puddles.get(id)
      if (!p) {
        p = new THREE.Mesh(puddleGeo, puddleMat)
        p.position.set(x, 0.014 + puddles.size * 0.0002, z); p.rotation.y = R(0, 6); p.scale.set(0.5, 1, 0.4); p.renderOrder = 4
        scene.add(p); puddles.set(id, p)
      }
      p.scale.x = Math.min(4.2, p.scale.x + dt * 1.1); p.scale.z = Math.min(3.2, p.scale.z + dt * 0.8)
      return p
    },
    smokeTone(x, y, z, force) {
      smoke.put({ x: x + R() * 0.35, y: y + R(0.2, 0.6), z: z + R() * 0.35, vx: R(0.1, 0.8), vy: R(1.3, 2.4), vz: R() * 0.4, rise: 0.35, brake: 0.35, s0: 0.25 * force, s1: R(1.1, 2.1) * force, r: R(0, 6), turn: R() * 0.7, t: 0, life: R(2.2, 3.8), bright: R(0.01, 0.045), alpha: 0.44, hot: 0 })
    },
    explosion(x, y, z, g = 1) {
      const mat = ballMat()
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(sphere, i ? mat.clone() : mat)
        m.position.set(x + (i ? R() * 1.1 : 0), y + (i ? R(0, 1.3) : 0.2), z + (i ? R() * 1.1 : 0))
        m.rotation.set(R(0, 6), R(0, 6), R(0, 6)); m.renderOrder = 11
        ephemeral.add(m); balls.push({ m, t: -i * 0.025, life: R(0.6, 0.95), r: (i ? R(1.0, 1.9) : 2.4) * g })
      }
      // Second burst, rising like a mushroom behind the first.
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(sphere, mat.clone())
        m.position.set(x + R() * 0.8, y + 1.2 + i * 0.7 * g, z + R() * 0.8); m.rotation.set(R(0, 6), R(0, 6), R(0, 6)); m.renderOrder = 11
        ephemeral.add(m); balls.push({ m, t: -0.16 - i * 0.09, life: R(0.8, 1.15), r: R(1.3, 2.0) * g })
      }
      for (let i = 0; i < 90; i++) {
        const a = R(0, 6.283), e = R(-0.15, 1.3), v = R(1.5, 8.5) * g
        fire.put({ x, y: y + R(0, 0.5), z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v * 0.8 + 1, vz: Math.sin(a) * Math.cos(e) * v, rise: 2.4, brake: 3.0, s0: R(0.55, 0.95), s1: R(1.2, 2.1), r: R(0, 6), turn: R() * 2.4, t: 0, life: R(0.45, 1.1), glow: 1 })
      }
      for (let i = 0; i < 90; i++) {
        const a = R(0, 6.283), v = R(0.3, 5)
        smoke.put({ x: x + Math.cos(a) * 0.5, y: y + R(0, 1.2), z: z + Math.sin(a) * 0.5, vx: Math.cos(a) * v, vy: R(0.5, 6), vz: Math.sin(a) * v, rise: 0.6, brake: 1.8, s0: 0.5, s1: R(1.6, 3.3), r: R(0, 6), turn: R() * 0.6, t: -0.1, life: R(2.2, 4.8), bright: R(0.01, 0.04), alpha: 0.66, hot: 1 })
      }
      // Ring of dust close to the ground.
      for (let i = 0; i < 70; i++) {
        const a = i / 70 * 6.283
        smoke.put({ x: x + Math.cos(a), y: 0.3, z: z + Math.sin(a), vx: Math.cos(a) * R(9, 15), vy: R(0, 0.6), vz: Math.sin(a) * R(9, 15), rise: 0.2, brake: 2.6, s0: 0.3, s1: R(1, 1.9), r: R(0, 6), turn: R(), t: 0, life: R(0.8, 1.7), bright: 0.11, alpha: 0.4, hot: 0 })
      }
      api.spark(x, y + 0.3, z, 0, 4, 0, 420, 13)
      api.rubble(x, y, z, 90, 10)
      api.shard(x, y + 0.4, z, 0, 0, 120)
      const ring = new THREE.Mesh(waveRing, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.55, 0.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
      ring.position.set(x, 0.12, z); ring.renderOrder = 11
      ephemeral.add(ring); waves.push({ ring, t: 0 })
      const l = lights.reduce((a, c) => (c.l.intensity < a.l.intensity ? c : a))
      l.l.position.set(x, y + 2.2, z); l.peak = 130 * g; l.t = 0
      const blot = new THREE.Mesh(blotGeo, blotMat)
      blot.position.set(x, 0.008 + blots.length * 0.0001, z); blot.scale.setScalar(R(6, 8)); blot.rotation.y = R(0, 6); blot.renderOrder = 1
      scene.add(blot); blots.push(blot)
      if (blots.length > 14) scene.remove(blots.shift())
    },
    /** Skidding wheel: links the current point to the same wheel's previous one. */
    mark(id, x, z, width, alpha) {
      const ant = trails.get(id)
      if (!ant) { trails.set(id, { x, z, lx: null }); return }
      const dx = x - ant.x, dz = z - ant.z, d = Math.hypot(dx, dz)
      if (d < 0.12) return
      if (d > 1.6) { trails.set(id, { x, z, lx: null }); return }
      const nx = -dz / d * width / 2, nz = dx / d * width / 2
      const i = nextOneMark++ % MARKS
      const from = ant.lx ?? [ant.x + nx, ant.z + nz, ant.x - nx, ant.z - nz]
      const to = [x + nx, z + nz, x - nx, z - nz]
      mPos.set([from[0], 0.011, from[1], from[2], 0.011, from[3], to[0], 0.011, to[1], to[2], 0.011, to[3]], i * 12)
      mA.fill(alpha, i * 4, i * 4 + 4)
      mGeo.attributes.position.needsUpdate = mGeo.attributes.a.needsUpdate = true
      trails.set(id, { x, z, lx: to })
    },
    letGo(id) { trails.delete(id) },
    clear(all = true) {
      smoke.p.length = fire.p.length = sparks.p.length = glass.p.length = debris.p.length = 0
      burner.clear()
      for (const s of lumes) s.force = 0
      for (const f of smoke.mat.uniforms.fires.value) f.w = 0
      for (const p of puddles.values()) scene.remove(p)
      puddles.clear()
      for (const b of balls) ephemeral.remove(b.m)
      for (const o of waves) ephemeral.remove(o.ring)
      balls.length = waves.length = 0
      for (const l of lights) l.peak = l.l.intensity = 0
      trails.clear()
      if (all) { mA.fill(0); mGeo.attributes.a.needsUpdate = true; for (const m of blots) scene.remove(m); blots.length = 0 }
    },
    walk(dt) {
      smoke.walk(dt, (q, f, c, i) => {
        const ember = q.hot * Math.max(0, 1 - f * 3.2)
        c[i] = q.bright + ember * 0.7; c[i + 1] = q.bright + ember * 0.17; c[i + 2] = q.bright * 1.15 + ember * 0.06
        return q.t < 0 ? 0 : q.alpha * Math.min(1, f * 9) * (1 - f) ** 1.3
      })
      fire.walk(dt, (q, f, c, i) => {
        // White → yellow → orange → dark red.
        const k = 1 - f
        c[i] = 3.0 * k ** 0.7; c[i + 1] = 1.2 * k ** 2.4 + 0.008; c[i + 2] = 0.3 * k ** 5
        return Math.min(1, f * 12 + 0.4) * k ** 0.8 * 0.8 * q.glow
      })
      sparks.walk(dt); glass.walk(dt); debris.walk(dt)
      burner.walk(dt)
      const t = performance.now() / 1000
      lumes.forEach((q, i) => { q.l.intensity = q.force * 20 * (0.78 + 0.14 * Math.sin(t * 23 + i * 2) + 0.12 * Math.sin(t * 37 + i) * Math.sin(t * 7)) })
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i]
        b.t += dt
        const f = Math.max(0, b.t / b.life)
        if (f >= 1) { ephemeral.remove(b.m); b.m.material.dispose(); balls.splice(i, 1); continue }
        b.m.scale.setScalar(0.2 + b.r * (1 - (1 - f) ** 3))
        b.m.position.y += dt * (1 + f * 3)
        b.m.material.uniforms.t.value = b.t
        b.m.material.uniforms.force.value = b.t < 0 ? 0 : (1 - f) ** 1.4
      }
      for (let i = waves.length - 1; i >= 0; i--) {
        const o = waves[i]
        o.t += dt
        if (o.t > 0.55) { ephemeral.remove(o.ring); o.ring.material.dispose(); waves.splice(i, 1); continue }
        o.ring.scale.setScalar(0.5 + o.t * 26); o.ring.material.opacity = (1 - o.t / 0.55) ** 2
      }
      let strong = null
      for (const s of lights) {
        s.t += dt
        s.l.intensity = s.peak * Math.exp(-s.t * 3.2) * (0.85 + Math.random() * 0.3)
        if (s.peak === 0 || s.l.intensity < 0.5) { s.l.intensity = 0 }
        if (!strong || s.l.intensity > strong.l.intensity) strong = s
      }
      smoke.mat.uniforms.flash.value.set(strong.l.position.x, strong.l.position.y, strong.l.position.z, strong.l.intensity * 0.02)
    },
  }
  return api
}
