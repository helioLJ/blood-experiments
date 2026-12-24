// The direction. There are four modes:
//   auto    follows the action by itself, cuts on impact, frames the explosion (cinema);
//   free    is yours: nothing moves it but your gestures;
//   follow  sticks to a car and you orbit around it;
//   hood    looks from inside, from the car's hood.
// Any gesture starts exactly from the current view, and automatic only comes back if you ask.
import * as THREE from "three"

const clampTo = (x, a, b) => Math.min(b, Math.max(a, x))
const short = a => Math.atan2(Math.sin(a), Math.cos(a))
const DIST_MIN = 2.2, DIST_MAX = 170

/** `buildings`: boxes {x, z, half, h} the lens does not enter. */
export function director(camera, buildings = []) {
  const target = new THREE.Vector3(0, 0.8, 0), want = new THREE.Vector3(), gaze = new THREE.Vector3()
  let rise = 0
  const s = {
    mode: "auto", az: 0.95, el: 0.27, dist: 24, wantAz: 0.95, wantEl: 0.27, wantDist: 16, target, wantTarget: new THREE.Vector3(0, 0.8, 0),
    cutAt: 0, focus: new THREE.Vector3(), tremor: 0, drift: 0.045, car: null, spin: { az: 0, el: 0 }, walk: new THREE.Vector3(),
    hood: { az: 0, el: 0 }, pos: new THREE.Vector3(), chase: null, stage: null,
  }

  const inside = (x, y, z, slack) => buildings.some(p => y < p.h + slack && Math.abs(x - p.x) < p.halfWidth + slack && Math.abs(z - p.z) < p.halfWidth + slack)

  /** Starts looking at `point` from where the lens is, without moving a millimeter. */
  function takeOver(point = gaze, pos = s.pos) {
    const dx = pos.x - point.x, dy = pos.y - point.y, dz = pos.z - point.z
    const d = Math.max(0.01, Math.hypot(dx, dy, dz))
    s.pos.copy(pos)
    target.copy(point); s.wantTarget.copy(point)
    s.az = s.wantAz = Math.atan2(dz, dx)
    s.el = s.wantEl = Math.asin(clampTo(dy / d, -1, 1))
    s.dist = s.wantDist = d
    s.mode = "free"; s.car = null; s.stage = null; s.chase = null; s.cutAt = 0; rise = 0
    s.spin.az = s.spin.el = 0; s.walk.set(0, 0, 0)
  }

  /** Ground directions of the screen plane, to move and pan relative to the view. */
  const front = () => [-Math.cos(s.az), -Math.sin(s.az)]

  return {
    state: s, takeOver,
    /** New scene. If the camera was yours, it stays yours and in the same place. */
    restart(az = 0.95, dist = 24, el = 0.27) {
      s.tremor = 0; s.chase = null; s.stage = null; s.cutAt = 0
      if (s.mode !== "auto") { if (s.mode !== "free") takeOver(); return }
      Object.assign(s, { az, el, dist: dist * 1.2, wantAz: az, wantEl: el, wantDist: dist })
      target.set(0, 0.8, 0); s.wantTarget.copy(target)
    },
    /** The same scene back at the start line: the view in hand stays as it is. */
    again() { s.tremor = 0; s.chase = null; s.stage = null; s.cutAt = 0 },
    automatic() {
      if (s.mode === "hood") takeOver()
      s.mode = "auto"; s.car = null; s.stage = null; s.cutAt = 0
    },
    follow(car) {
      if (s.mode === "hood") takeOver()
      s.mode = "follow"; s.car = car; s.stage = null; s.chase = null; s.cutAt = 0
      s.wantAz = s.az; s.wantEl = clampTo(s.el, 0.08, 1.2); s.wantDist = clampTo(s.dist, 5, 11)
    },
    hood(car) { s.mode = "hood"; s.car = car; s.stage = null; s.chase = null; s.hood.az = 0; s.hood.el = 0 },

    // --- gestures ---
    /** Drag, in pixels. In automatic, takes over the view first. */
    spin(dx, dy) {
      if (s.mode === "auto") takeOver()
      if (s.mode === "hood") { s.hood.az = clampTo(s.hood.az + dx * 0.005, -2.6, 2.6); s.hood.el = clampTo(s.hood.el - dy * 0.004, -0.6, 0.6); return }
      s.wantAz += dx * 0.0062; s.wantEl = clampTo(s.wantEl + dy * 0.0048, -0.05, 1.5)
    },
    /** Momentum left when the finger lets go, in radians per second. */
    pack(vx, vy) { if (s.mode !== "auto" && s.mode !== "hood") { s.spin.az = clampTo(vx * 0.0062, -3, 3); s.spin.el = clampTo(vy * 0.0048, -1.5, 1.5) } },
    halt() { s.spin.az = s.spin.el = 0 },
    /** `f` < 1 zooms in. When zooming in, the focus moves toward the point under the pointer. */
    approach(f, point) {
      if (s.mode === "auto") takeOver()
      if (s.mode === "hood") return
      const d = clampTo(s.wantDist * f, DIST_MIN, DIST_MAX)
      const k = d / s.wantDist
      if (point && s.mode === "free" && k < 1) s.wantTarget.lerp(point, 1 - k)
      s.wantDist = d
    },
    /** Drags the ground along with the pointer. */
    pan(dx, dy) {
      if (s.mode !== "free") takeOver()
      const k = s.dist * 0.0017, [fx, fz] = front()
      s.wantTarget.x += (fz * dx + fx * dy) * k
      s.wantTarget.z += (-fx * dx + fz * dy) * k
    },
    /** Keyboard: `mx` right, `mz` forward, `my` up (each from -1 to 1). */
    walk_(mx, mz, my, quick, dt) {
      const wanted = want.set(0, 0, 0)
      if (mx || mz || my) {
        if (s.mode !== "free") takeOver()
        const v = Math.max(9, s.dist * 0.9) * (quick ? 3 : 1), [fx, fz] = front(), n = Math.hypot(mx, mz) || 1
        wanted.set((fx * mz - fz * mx) / n * v, my * v * 0.6, (fz * mz + fx * mx) / n * v)
      }
      s.walk.lerp(wanted, 1 - Math.exp(-dt * 9))
      if (s.walk.lengthSq() < 1e-4 || s.mode !== "free") { s.walk.set(0, 0, 0); return }
      s.wantTarget.addScaledVector(s.walk, dt)
      target.addScaledVector(s.walk, dt)
    },
    /** Centers the focus on a point, sliding there. */
    recenter(point, dist) {
      if (s.mode !== "free") takeOver()
      s.wantTarget.set(point.x, Math.max(0.5, point.y), point.z)
      if (dist) { s.wantDist = dist; s.wantEl = clampTo(s.wantEl, 0.16, 0.9) }
    },
    look(x, z) { takeOver(); s.wantTarget.set(x, 0.8, z); target.set(x, 0.8, z) },

    // --- what only automatic obeys ---
    /** Sticks to a freshly launched car: `where()` returns {x, y, z, vx, vz}. */
    chase(where) { if (s.mode === "auto") s.chase = { where, t: 4.5 } },
    /**
     * Frames an event: `where()` returns the point; after `wait` seconds the
     * camera goes to a low angle with no car in front and stays there for `dur`.
     */
    stage(where, { dist = 14, el = 0.22, dur = 4, wait = 0, arena = false }, cars = () => []) {
      if (s.mode !== "auto") return
      s.stage = { where, dist, el, t: dur, dur, wait, cars, arena, az: null, revise: 0, rise: 0 }
    },
    shake(f) { s.tremor = Math.min(1.2, s.tremor + f) },
    /** Strong hit: moves in, lowers the camera and looks from the side. */
    cut(x, y, z, vx, vz, lightweight = null) {
      if (s.mode !== "auto" || s.cutAt > 0.8 || (s.stage && s.stage.wait <= 0)) return
      s.chase = null
      s.focus.set(x, Math.max(0.6, y), z)
      const side = Math.atan2(vz, vx) + Math.PI / 2
      const nearby = [side, side + Math.PI].reduce((a, c) => (Math.abs(short(c - s.az)) < Math.abs(short(a - s.az)) ? c : a))
      s.wantAz = s.az + short(nearby - s.az) * 0.75 + 0.18
      if (lightweight !== null) s.wantAz = s.az + short([lightweight - 0.65, lightweight + 0.65].reduce((a, c) => (Math.abs(short(c - s.az)) < Math.abs(short(a - s.az)) ? c : a)) - s.az)
      s.wantEl = Math.max(0.21, (s.minEl ?? 0) - 0.08); s.wantDist = Math.max(11.5, (s.minDist ?? 0) - 6); s.cutAt = 2.4
    },

    /** One frame. `cars` weigh in the automatic framing; `nearby` may not cover the lens. */
    walk(dt, cars, nearby = cars, followed = null, fixed = null) {
      s.cutAt = Math.max(0, s.cutAt - dt)
      let onStage = false
      if (s.mode === "auto" && fixed) {
        // Before the start: the still view that shows everyone in place.
        s.wantAz = s.az + short(fixed.az - s.az); s.wantEl = fixed.el; s.wantDist = fixed.dist
        target.lerp(want.set(fixed.x, 0.9, fixed.z), 1 - Math.exp(-dt * 6))
      } else if (s.mode === "auto") {
        // During the cut, the focus follows the cars involved.
        if (s.cutAt > 0 && cars.length) {
          let sx = 0, sy = 0, sz = 0, sum = 0
          for (const c of cars) {
            const d = Math.hypot(c.x - s.focus.x, c.z - s.focus.z)
            if (d < 8) { const w = c.weight / (1 + d * d * 0.15); sx += c.x * w; sy += c.y * w; sz += c.z * w; sum += w }
          }
          if (sum > 0) s.focus.lerp(want.set(sx / sum, Math.max(0.8, sy / sum), sz / sum), 1 - Math.exp(-dt * 4))
        }
        if (s.chase) {
          const p = s.chase.where()
          s.chase.t -= dt
          if (s.chase.t <= 0 || Math.hypot(p.vx, p.vz) < 3) s.chase = null
          else {
            // Behind and slightly to the side, looking where the car is going.
            s.wantAz = s.az + short(Math.atan2(-p.vz, -p.vx) + 0.42 - s.az)
            s.wantEl = 0.23; s.wantDist = 12.5
            target.lerp(want.set(p.x + p.vx * 0.22, Math.max(0.8, p.y), p.z + p.vz * 0.22), 1 - Math.exp(-dt * 9))
          }
        }
        if (s.stage) {
          const q = s.stage
          if (q.wait > 0) q.wait -= dt
          else {
            const p = q.where()
            // The clearest angle, always under review: a loose car may roll in front of the lens.
            q.revise -= dt
            if (q.revise <= 0) {
              q.revise = 0.4
              const list = q.cars()
              // How blocked the `az` angle is.
              const covered = az => {
                const cx = p.x + Math.cos(az) * q.dist, cz = p.z + Math.sin(az) * q.dist, dx = cx - p.x, dz = cz - p.z
                // In the arena, the lens stays inside the barriers.
                let n = q.arena && (Math.abs(cx) > 22 || Math.abs(cz) > 22) ? 2 : 0
                for (const c of list) {
                  const t = ((c.x - p.x) * dx + (c.z - p.z) * dz) / (dx * dx + dz * dz)
                  if (t > 0.04 && t < 1.15 && Math.hypot(c.x - p.x - dx * t, c.z - p.z - dz * t) < c.radius) n += 1.2 - Math.min(t, 1) * 0.5
                }
                return n
              }
              const current = q.az ?? s.az
              const note = az => covered(az) + Math.abs(short(az - current)) * 0.12
              const best = Array.from({ length: 20 }, (_, i) => current + (i - 10) * Math.PI / 10).reduce((a, c) => (note(c) < note(a) ? c : a), current)
              if (q.az === null || covered(q.az) - covered(best) > 0.5) q.az = s.az + short(best - s.az)
              // There is still something in front: looks from higher up.
              q.rise = covered(q.az) > 0.3 ? 0.14 : 0
            }
            onStage = true
            s.chase = null; s.cutAt = 0
            q.t -= dt
            s.wantAz = q.az + (q.dur - q.t) * 0.035; s.wantEl = q.el + q.rise; s.wantDist = q.dist
            target.lerp(want.set(p.x, clampTo(p.y + 0.7, 1, 2.6), p.z), 1 - Math.exp(-dt * 4.5))
            if (q.t <= 0) s.stage = null
          }
        }
        if (!onStage && !s.chase && cars.length) {
          if (s.cutAt > 0) want.copy(s.focus)
          else {
            let sx = 0, sz = 0, sum = 0
            for (const c of cars) { sx += c.x * c.weight; sz += c.z * c.weight; sum += c.weight }
            sx /= sum; sz /= sum
            let radius = 0
            for (const c of cars) radius += Math.hypot(c.x - sx, c.z - sz) * c.weight
            radius /= sum
            want.set(sx, 0.9, sz)
            s.wantDist = clampTo(9 + radius * 1.25, s.minDist ?? 12, 30)
            s.wantEl = s.minEl ?? 0.26
            s.wantAz += dt * s.drift
          }
          target.lerp(want, 1 - Math.exp(-dt * (s.cutAt > 0 ? 5 : 2.2)))
        }
      } else if (s.mode === "follow") {
        if (followed) s.wantTarget.set(followed.x, Math.max(0.7, followed.y + 0.2), followed.z)
        target.lerp(s.wantTarget, 1 - Math.exp(-dt * 10))
      } else if (s.mode === "free") {
        // Slight inertia after letting go.
        s.wantAz += s.spin.az * dt; s.wantEl = clampTo(s.wantEl + s.spin.el * dt, -0.05, 1.5)
        const brake = Math.exp(-dt * 7)
        s.spin.az *= brake; s.spin.el *= brake
        s.wantTarget.set(clampTo(s.wantTarget.x, -75, 75), clampTo(s.wantTarget.y, 0.3, 45), clampTo(s.wantTarget.z, -75, 75))
        target.lerp(s.wantTarget, 1 - Math.exp(-dt * 12))
      }
      s.tremor *= Math.exp(-dt * 5)

      if (s.mode === "hood" && followed) {
        // Just ahead of the windshield; on the truck, from the top of the cab.
        const high = followed.truck ? 2.5 : 0.82, advance = followed.truck ? 3.2 : 0.3
        s.pos.set(followed.x + followed.fx * advance, followed.y + high, followed.z + followed.fz * advance)
        const a = Math.atan2(followed.fz, followed.fx) + s.hood.az, e = s.hood.el - 0.19
        gaze.set(s.pos.x + Math.cos(a) * Math.cos(e) * 8, s.pos.y + Math.sin(e) * 8, s.pos.z + Math.sin(a) * Math.cos(e) * 8)
      } else {
        const manual = s.mode === "free" || s.mode === "follow"
        const k = 1 - Math.exp(-dt * (manual ? 18 : fixed || s.chase ? 4 : onStage ? 3 : s.cutAt > 0 ? 3.4 : 1.4))
        s.az += (s.wantAz - s.az) * k; s.el += (s.wantEl - s.el) * k; s.dist += (s.wantDist - s.dist) * k
        // Does not enter buildings: shortens the arm to the first wall.
        let d = s.dist
        const point = t => [target.x + Math.cos(s.az) * Math.cos(s.el) * t, target.y + Math.sin(s.el) * t, target.z + Math.sin(s.az) * Math.cos(s.el) * t]
        for (let t = 2; t <= s.dist; t += 1) if (inside(...point(t), 0.8)) { d = Math.max(DIST_MIN, t - 1.2); break }
        const [x, y, z] = point(d)
        s.pos.set(x, Math.max(0.35, y), z)
        if (s.mode === "auto") {
          // Never inside the bodywork: if a car gets close to the lens, the camera rises.
          let missing = 0
          for (const c of nearby) {
            const dc = Math.hypot(c.x - x, c.z - z)
            if (dc < 6.5) missing = Math.max(missing, (c.y + 2.4 - s.pos.y) * clampTo((6.5 - dc) / 2.5, 0, 1))
          }
          rise += (missing - rise) * (1 - Math.exp(-dt * 9))
          s.pos.y += rise
        }
        gaze.copy(target)
      }
      const t = performance.now() / 1000, a = s.tremor * s.tremor * (s.mode === "auto" ? 0.34 : 0.14)
      camera.position.copy(s.pos)
      camera.lookAt(gaze)
      camera.position.x += Math.sin(t * 47) * a; camera.position.y += Math.sin(t * 61 + 2) * a * 0.7
      camera.rotateZ(Math.sin(t * 39) * a * 0.03)
      return gaze
    },
  }
}
