// Hot air: after a scene with fire, changing scenes, repeating or opening the replay zeroes the distortion.
export default async ({ page, shot, wait }) => {
  await page.waitForFunction(() => window.crash?.ready, null, { timeout: 30000 })
  /** Change scenes: with the panel collapsed, opens it first. */
  const openScene = async n => { if (!(await page.locator("#cast").isVisible())) await page.click("#prepare"); await page.click(`[data-scene="${n}"]`) }
  let failures = 0
  const check = (n, ok, extra = "") => { if (!ok) failures++; console.log(`${ok ? "OK  " : "FAIL"} ${n} ${extra}`) }
  const heat = () => page.evaluate(() => window.crash.view().heat)
  const zero = v => v.every(w => w === 0)
  /** Wall with a truck, started, detonated: guaranteed fire and heat on. */
  const ignite = async () => {
    await openScene("wall"); await wait(300)
    if (!(await page.locator("#cast").isVisible())) await page.click("#prepare")
    await page.click('[data-slot="0"] [data-kind="3"]'); await wait(300)
    await page.click("#startBtn"); await wait(2500)
    await page.keyboard.press("x")
    await page.waitForFunction(() => window.crash.view().heat.some(w => w > 0), null, { timeout: 15000 })
  }
  for (const [scene, name] of [["wall", "wall"], ["frontal", "frontal"]]) {
    await ignite()
    check(`there is heat with fire (before ${name})`, !zero(await heat()), JSON.stringify(await heat()))
    await openScene(scene); await wait(1500)
    const v = await page.evaluate(() => window.crash.view())
    check(`${name} stopped after the fire: zero heat`, v.waiting && zero(v.heat), JSON.stringify(v.heat))
    await shot(`q-${name}-stopped`)
  }
  await ignite(); await page.click("#reset"); await wait(400)
  check("Repeat zeroes the heat", zero(await heat()), JSON.stringify(await heat()))
  await ignite(); await wait(3000); await page.click("#replay"); await wait(300)
  check("replay before the fire: zero heat", zero(await heat()), JSON.stringify(await heat()))
  console.log(failures ? `${failures} failure(s)` : "heat: all good")
}
