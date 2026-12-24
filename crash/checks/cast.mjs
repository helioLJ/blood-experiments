// Choosing cars: wall with the four kinds, before and after; truck × sports head-on; screens.
export default async ({ page, shot, wait }) => {
  await page.waitForFunction(() => window.crash?.ready, null, { timeout: 30000 })
  let failures = 0
  const check = (n, ok, extra = "") => { if (!ok) failures++; console.log(`${ok ? "OK  " : "FAIL"} ${n} ${extra}`) }
  const est = () => page.evaluate(() => ({ ...window.crash.state(), waiting: window.crash.view().waiting }))
  /** Change scenes: with the panel collapsed, opens it first. */
  const scene = async n => { if (!(await page.locator("#cast").isVisible())) await page.click("#prepare"); await page.click(`[data-scene="${n}"]`) }
  check("the first opening waits for the start", (await est()).waiting)
  await scene("wall"); await wait(500)
  check("wall opens stopped", (await est()).waiting)
  for (const [i, name] of ["sedan", "sports", "suv", "truck"].entries()) {
    await page.click(`[data-slot="0"] [data-kind="${i}"]`); await wait(2200)
    const a = await est(); await wait(600); const b = await est()
    check(`${name}: stopped at the start line`, b.waiting && Math.abs(a.cars[0].x - b.cars[0].x) < 0.02)
    await shot(`m-${name}-before`)
    await page.keyboard.press("Enter"); await wait(2300)
    await shot(`m-${name}-after`)
    const c = (await est()).cars[0]
    check(`${name}: left, hit and dented`, c.damage > 8000, `(damage ${Math.round(c.damage / 1000)})`)
    if (i < 3) { await page.click("#prepare"); await wait(300) }
  }
  check("the panel collapses after the start", await page.evaluate(() => getComputedStyle(document.getElementById("cast")).display === "none"))
  await scene("frontal"); await wait(300)
  await page.click('[data-slot="0"] [data-kind="3"]'); await page.click('[data-slot="1"] [data-kind="1"]'); await wait(2200)
  await shot("fr-before")
  await scene("wall"); await scene("frontal"); await wait(300)
  check("the choice persists when coming back", await page.evaluate(() => ['[data-slot="0"] [data-kind="3"]', '[data-slot="1"] [data-kind="1"]'].every(q => document.querySelector(q).getAttribute("aria-pressed") === "true")))
  await page.click("#startBtn"); await wait(1500); await shot("fr-hit"); await wait(3500); await shot("fr-after")
  await page.click("#reset"); await wait(600)
  const r = await est()
  check("Repeat rebuilds and waits for the start", r.waiting && r.cars.length === 2)
  for (const [nameScene, n] of [["crossroads", "cr"], ["pileup", "en"], ["ramp", "ra"], ["demolition", "from"]]) {
    await scene(nameScene); await wait(2000); await shot(`${n}-startLine`)
  }
  await page.click('[data-lottery="0"]'); await page.click('[data-lottery="1"]'); await page.click('[data-lottery="2"]'); await wait(1500)
  check("Derby only draws the marked kinds", await page.evaluate(() => window.crash.state().cars.length === 8))
  await shot("from-only-truck"); await page.keyboard.press("Enter"); await wait(3000); await shot("from-running")
  await page.click("#launch"); await wait(300); await shot("la-mode")
  await page.keyboard.press("Escape")
  for (const [w, h] of [[1024, 700], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h })
    await scene("ramp"); await wait(2000); await shot(`t${w}-startLine`)
    await scene("frontal"); await wait(1000); await shot(`t${w}-frontal`)
    await page.click("#startBtn"); await wait(1500); await shot(`t${w}-running`)
  }
  console.log(failures ? `${failures} failure(s)` : "cast: all good")
}
