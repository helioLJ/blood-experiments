// The truck box seen from behind: closed, latch giving way, doors open with cargo coming out; wall and explosion.
export default async ({ page, shot, wait }) => {
  await page.waitForFunction(() => window.crash?.ready, null, { timeout: 30000 })
  let failures = 0
  const check = (n, ok, extra = "") => { if (!ok) failures++; console.log(`${ok ? "OK  " : "FAIL"} ${n} ${extra}`) }
  const scene = async n => { if (!(await page.locator("#cast").isVisible())) await page.click("#prepare"); await page.click(`[data-scene="${n}"]`) }
  const boxes = s => s.inside.toString(2).split("1").length - 1
  const cargo = i => page.evaluate(i => window.crash.cargo(i), i)
  const n = () => page.evaluate(() => window.crash.state().cars.length)
  /** Lens behind and beside truck `i`, tied to it. */
  const look = (i, turn = 0.45, dist = 10, el = 0.16) => page.evaluate(([i, turn, dist, el]) => {
    const b = window.crash, c = b.camera, t = b.state().cars[i]
    c.mode = "free"; c.target.set(t.x, 2, t.z); c.wantTarget.set(t.x, 2, t.z)
    Object.assign(c, { az: Math.PI + turn, wantAz: Math.PI + turn, el, wantEl: el, dist, wantDist: dist })
  }, [i, turn, dist, el])
  const some = () => page.evaluate(() => document.querySelectorAll("#prepare, #actions, #cameras, #corner, header, #tip, #scoreboard").forEach(e => (e.style.visibility = "hidden")))
  const show = () => page.evaluate(() => document.querySelectorAll("#prepare, #actions, #cameras, #corner, header, #tip, #scoreboard").forEach(e => (e.style.visibility = "")))

  await scene("wall"); await page.click('[data-slot="0"] [data-kind="3"]'); await wait(500)
  await some(); await look(0); await wait(600); await shot("k1-closed")
  check("stopped: doors closed, eight crates inside", (await cargo(0)).inside === 255 && !(await cargo(0)).latch)
  await show(); await page.click("#startBtn"); await wait(1500); await some()
  await look(0, 1.1, 12); await wait(500); await shot("k2-wall")
  const m = await cargo(0)
  check("wall: no crate outside", m.inside === 255 && (await n()) === 1, JSON.stringify(m))
  // Explosion.
  await show(); await page.keyboard.press("x"); await some(); await look(0, 0.85, 16, 0.3)
  await wait(200); await shot("k6-explosion"); await wait(900); await shot("k7-explosion"); await wait(1500)
  const e = await cargo(0)
  check("explosion: doors torn off together with the cargo", e.tornOff === 3 && boxes(e) <= 3, JSON.stringify(e))

  // Hit from behind: a stopped truck gets hit by another one (launched with L).
  await show(); await scene("wall"); await wait(500)
  await page.evaluate(() => window.crash.hitRear())
  await some()
  await look(0, 1.15, 11, 0.5)
  let seen = 0
  for (let q = 0; q < 40 && seen < 3; q++) {
    await wait(60)
    const s = await cargo(0)
    if (seen === 0 && s.latch) { await look(0, 1.15, 11, 0.5); await shot("k3-latch"); seen = 1 }
    else if (seen === 1 && s.doors.some(a => a > 1)) { await look(0, 1.15, 11, 0.5); await shot("k4-areOpen"); seen = 2 }
    else if (seen === 2 && s.inside < 255) { await wait(150); await look(0, 1.15, 11, 0.5); await shot("k5-leaving"); seen = 3 }
  }
  await wait(700); await look(0, 0.7, 11, 0.42); await wait(120); await shot("k5b-outside")
  const t = await cargo(0)
  check("rear: latch gives way, doors open, crates come out", t.latch === 1 && t.inside < 255, JSON.stringify(t))
  await show(); await page.click("#reset"); await wait(500)
  check("Repeat closes the doors and puts the cargo back", (await cargo(0)).inside === 255 && !(await cargo(0)).latch)
  console.log(failures ? `${failures} failure(s)` : "cargo: all good")
}
