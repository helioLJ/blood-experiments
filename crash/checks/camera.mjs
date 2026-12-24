// Camera controls with real gestures. Each line says what was checked.
export default async ({ page, shot, wait }) => {
  await page.waitForFunction(() => window.crash?.ready, null, { timeout: 30000 })
  let failures = 0
  const check = (name, ok, extra = "") => { if (!ok) failures++; console.log(`${ok ? "OK  " : "FAIL"} ${name} ${extra}`) }
  const v = () => page.evaluate(() => window.crash.view())
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const drag = async (x0, y0, x1, y1, button = "left") => { await page.mouse.move(x0, y0); await page.mouse.down({ button: button }); await page.mouse.move(x1, y1, { steps: 12 }); await wait(130); await page.mouse.up({ button: button }) }
  // Measures the jump: the view on the frame before and the frame after a minimal gesture.
  const takesOverWithoutJump = async name => {
    const jump = await page.evaluate(async () => {
      const q = () => new Promise(r => requestAnimationFrame(() => r()))
      const b = window.crash, screen = document.getElementById("screen")
      await q()
      const before = b.view()
      const ev = (t, x, y) => screen.dispatchEvent(new PointerEvent(t, { pointerId: 1, clientX: x, clientY: y, button: 0, bubbles: true }))
      // setPointerCapture does not accept a made-up pointer.
      screen.setPointerCapture = () => {}
      ev("pointerdown", 400, 400); ev("pointermove", 406, 400); ev("pointerup", 406, 400)
      await q(); await q()
      const after = b.view()
      delete screen.setPointerCapture
      return { d: Math.hypot(...before.base.map((x, i) => x - after.base[i])), dist: after.dist, mode: after.mode, fov: before.fov - after.fov }
    })
    // 6 px of drag is 2 degrees of orbit: only that may change.
    check(`${name}: takes over without a jump`, jump.mode === (name === "hood" ? "hood" : "free") && jump.d < jump.dist * 0.08 + 0.3 && jump.fov === 0, `(shifted ${jump.d.toFixed(2)} m a ${jump.dist.toFixed(1)} m)`)
  }
  const notSteal = async (name, ms) => {
    await wait(500); const a = await v(); await wait(ms); const b = await v()
    check(`${name}: automatic does not take back over`, b.mode === "free" && dist(a.target, b.target) < 0.05 && Math.abs(a.dist - b.dist) < 0.05 && Math.abs(a.az - b.az) < 0.02, `(target ${dist(a.target, b.target).toFixed(3)} m, dist ${(b.dist - a.dist).toFixed(2)}, az ${(b.az - a.az).toFixed(3)}, ${b.mode})`)
  }

  /** A point free of cars, visible outside the bars, and a second one 5 m ahead. */
  const free = () => page.evaluate(() => {
    const b = window.crash, cs = b.state().cars
    const fits = p => p.front && p.x > 120 && p.x < innerWidth - 120 && p.y > 170 && p.y < innerHeight - 210 && document.elementFromPoint(p.x, p.y)?.id === "screen"
    for (let x = -14; x <= 14; x += 2) for (let z = -14; z <= 14; z += 2) {
      if (cs.some(c => Math.hypot(c.x - x, c.z - z) < 6)) continue
      const from = b.onScreen(x, 0, z), to = b.onScreen(x + 5, 0, z)
      if (fits(from) && fits(to)) return [from, to]
    }
  })
  /** Change scenes: with the panel collapsed, opens it first. */
  const scene = async n => { if (!(await page.locator("#cast").isVisible())) await page.click("#prepare"); await page.click(`[data-scene="${n}"]`) }
  await wait(1500)
  check("opens waiting for the start", (await v()).waiting)
  await page.keyboard.press("Enter")
  check("opens in automatic", (await v()).mode === "auto")
  await takesOverWithoutJump("slow motion")
  await notSteal("hit, fire and explosion", 7000)

  const a0 = await v(); await drag(500, 450, 800, 520); await wait(500); const a1 = await v()
  check("dragging orbits", Math.abs(a1.az - a0.az) > 1 && a1.el > a0.el, `(az ${a0.az.toFixed(2)}→${a1.az.toFixed(2)})`)

  await page.mouse.move(720, 450)
  await page.mouse.wheel(0, -400); await wait(500); const a2 = await v()
  check("wheel or two fingers zooms in", a2.dist < a1.dist * 0.8, `(${a1.dist.toFixed(1)}→${a2.dist.toFixed(1)} m)`)
  await page.keyboard.down("Control"); await page.mouse.wheel(0, 40); await page.keyboard.up("Control"); await wait(500); const a3 = await v()
  const zoomPage = await page.evaluate(() => visualViewport.scale)
  check("pinch (ctrl+wheel) zooms out without zooming the page", a3.dist > a2.dist * 1.2 && zoomPage === 1, `(${a2.dist.toFixed(1)}→${a3.dist.toFixed(1)} m)`)

  await page.keyboard.down("Alt"); await drag(700, 500, 900, 500); await page.keyboard.up("Alt"); await wait(400); const a4 = await v()
  check("Option+drag pans along the ground", dist(a3.target, a4.target) > 2 && Math.abs(a4.az - a3.az) < 0.02 && Math.abs(a4.target[1] - a3.target[1]) < 0.05, `(${dist(a3.target, a4.target).toFixed(1)} m)`)
  await drag(700, 500, 560, 500, "right"); await wait(400); const a5 = await v()
  check("right button pans", dist(a4.target, a5.target) > 1)

  for (const [key, name] of [["KeyW", "W"], ["KeyA", "A"], ["KeyS", "S"], ["KeyD", "D"], ["KeyE", "E"], ["KeyQ", "Q"], ["ArrowLeft", "left arrow"], ["ArrowUp", "up arrow"]]) {
    const b = await v(); await page.keyboard.down(key); await wait(500); await page.keyboard.up(key); await wait(500); const c = await v()
    const d = [c.target[0] - b.target[0], c.target[2] - b.target[2]], front = d[0] * -Math.cos(b.az) + d[1] * -Math.sin(b.az), side = d[0] * Math.sin(b.az) + d[1] * -Math.cos(b.az)
    const ok = { W: front > 2, S: front < -2, D: side > 2, A: side < -2, E: c.target[1] - b.target[1] > 1, Q: c.target[1] < b.target[1] - 0.5, "left arrow": c.az < b.az - 0.4, "up arrow": c.el > b.el + 0.2 }[name]
    check(`key ${name}`, ok)
  }
  const s0 = await v(); await page.keyboard.down("KeyW"); await wait(500); await page.keyboard.up("KeyW"); await wait(400); const s1 = await v()
  await page.keyboard.down("ShiftLeft"); await page.keyboard.down("KeyS"); await wait(500); await page.keyboard.up("KeyS"); await page.keyboard.up("ShiftLeft"); await wait(400); const s2 = await v()
  check("Shift accelerates", dist(s1.target, s2.target) > dist(s0.target, s1.target) * 2, `(${dist(s0.target, s1.target).toFixed(1)} → ${dist(s1.target, s2.target).toFixed(1)} m)`)

  await page.keyboard.press("KeyF"); await wait(900); const f = await v()
  check("F goes back to the action and stays free", f.mode === "free" && Math.hypot(f.target[0], f.target[2]) < 25, `(target ${f.target[0].toFixed(0)},${f.target[2].toFixed(0)})`)
  await shot("c1-free")

  // Double click on a point of the ground, far from any car (otherwise the click is on the car).
  const [targetGround] = await free()
  const d0 = await v(); await page.mouse.dblclick(targetGround.x, targetGround.y); await wait(900); const d1 = await v()
  check("double click on the ground centers", dist(d0.target, d1.target) > 2 && d1.mode === "free", `(${dist(d0.target, d1.target).toFixed(1)} m, ${d1.mode})`)
  // Follow a car by clicking on it.
  await page.click("#reset"); await wait(600)
  check("restarting does not go back to automatic", (await v()).mode === "free")
  await page.keyboard.press("KeyC"); await wait(1800); await page.keyboard.press("KeyC")
  const targetCar = await page.evaluate(() => { const b = window.crash; for (const c of b.state().cars) { const p = b.onScreen(c.x, c.y, c.z); if (p.front && p.x > 200 && p.x < innerWidth - 200 && p.y > 150 && p.y < innerHeight - 260) return p } return null })
  console.log("    car on screen", JSON.stringify(targetCar))
  if (targetCar) await page.mouse.click(targetCar.x, targetCar.y)
  await wait(900); const g = await v()
  check("clicking a car follows the car", g.mode === "follow")
  await drag(500, 450, 760, 450); await wait(400); const g1 = await v()
  check("dragging orbits the followed car", g1.mode === "follow" && Math.abs(g1.az - g.az) > 1)
  await shot("c2-follow")
  const onCar = await page.evaluate(() => { const b = window.crash; for (const c of b.state().cars) { const p = b.onScreen(c.x, c.y, c.z); if (p.front && p.x > 200 && p.x < innerWidth - 200 && p.y > 150 && p.y < innerHeight - 260) return p } return null })
  if (onCar) { await page.mouse.dblclick(onCar.x, onCar.y); await wait(700) }
  check("double click on a car centers on it", !!onCar && (await v()).mode === "follow")
  const g1b = await v()
  await page.keyboard.press("Tab"); await wait(600); const g2 = await v()
  check("Tab goes to the next one", g2.mode === "follow" && g2.car !== g1b.car, `(${g1b.car}→${g2.car})`)
  await page.click('[data-camera="hood"]'); await wait(700); await shot("c3-hood")
  check("hood", (await v()).mode === "hood")
  await takesOverWithoutJump("hood")

  // Launching: L mode and Shift+drag.
  await page.keyboard.press("KeyC"); check("C goes back to automatic", (await v()).mode === "auto")
  await scene("wall"); await wait(400); await page.keyboard.press("Enter")
  const n0 = await page.evaluate(() => window.crash.state().cars.length)
  await wait(1200)
  await page.keyboard.down("Shift"); const [i0, i1] = await free(); await drag(i0.x, i0.y, i1.x, i1.y); await page.keyboard.up("Shift"); await wait(300)
  check("Shift+drag launches", (await page.evaluate(() => window.crash.state().cars.length)) === n0 + 1)
  await page.keyboard.press("KeyL"); check("L turns launch mode on", (await v()).launch)
  await wait(1500)
  const [j0, j1] = await free(); await drag(j0.x, j0.y, j1.x, j1.y); await wait(300)
  check("in launch mode, dragging launches", (await page.evaluate(() => window.crash.state().cars.length)) === n0 + 2)
  await shot("c4-launch")
  const beforeTurn = await v(); await drag(500, 450, 700, 450); await wait(300); const turn = await v()
  check("a launch is one-shot: the next drag orbits again", !turn.launch && Math.abs(turn.az - beforeTurn.az) > 0.8 && (await page.evaluate(() => window.crash.state().cars.length)) === n0 + 2)

  // A gesture in the middle of an explosion.
  await scene("crossroads"); await page.keyboard.press("Enter"); await wait(2500)
  await page.keyboard.press("KeyX"); await wait(250)
  await takesOverWithoutJump("explosion")
  await notSteal("during the explosion", 3000)
  await page.click('[data-camera="auto"]')

  // Gesture and pause in the replay.
  await wait(2500); await page.keyboard.press("KeyV"); await wait(1500)
  check("replay started", (await v()).replay)
  await takesOverWithoutJump("replay")
  await page.keyboard.press("Space"); await wait(200); const r0 = await v(); await drag(500, 450, 800, 430); await wait(700); const r1 = await v()
  check("replay pauses and the camera orbits", r0.paused && r1.t === r0.t && Math.abs(r1.az - r0.az) > 1)
  await shot("c5-replay")
  await page.keyboard.press("Space"); await wait(16000); const r2 = await v()
  check("the end of the replay keeps the free camera", !r2.replay && r2.mode === "free")
  await page.keyboard.press("KeyH"); await wait(300); await shot("c6-help"); await page.keyboard.press("Escape")
  await page.setViewportSize({ width: 1024, height: 700 }); await wait(500); await shot("c7-1024")
  console.log(failures ? `${failures} failure(s)` : "controls: all good")
}
