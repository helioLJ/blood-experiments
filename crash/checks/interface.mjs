// The interface used by someone who has never seen it: each step checks the game's state.
// Then, at four widths and at each moment: nothing overlaps, nothing leaves the screen, 40 px targets.
export default async ({ page, shot, wait }) => {
  await page.waitForFunction(() => window.crash?.ready, null, { timeout: 30000 })
  let failures = 0
  const check = (n, ok, extra = "") => { if (!ok) failures++; console.log(`${ok ? "OK  " : "FAIL"} ${n} ${extra}`) }
  const v = () => page.evaluate(() => window.crash.view())
  const cars = () => page.evaluate(() => window.crash.state().cars)
  const ve = q => page.locator(q).isVisible()
  const locked = q => page.locator(q).isDisabled()
  const mainOnes = () => page.evaluate(() => [...document.querySelectorAll("button.strong")].filter(b => b.checkVisibility()).map(b => b.id))
  /** What is on screen may not intersect, leave the screen or create scrolling. */
  const tidy = async moment => {
    await page.mouse.move(2, 300); await wait(120)
    const r = await page.evaluate(() => {
      const blocks = ["header h1", "header p", "#info", "#corner", "#settings", "#prepare", "#cast", "#derby", "#scoreboard.visible", "#actions", "#modes", "#modeName", "#launcher", "#tip.visible", "#badge"]
      const boxes = blocks.map(q => [q, document.querySelector(q)]).filter(([, e]) => e?.checkVisibility({ visibilityProperty: true })).map(([q, e]) => [q, e.getBoundingClientRect()]).filter(([, b]) => b.width)
      const cross = [], outside = []
      boxes.forEach(([a, p], i) => {
        if (p.left < -0.5 || p.top < -0.5 || p.right > innerWidth + 0.5 || p.bottom > innerHeight + 0.5) outside.push(a)
        for (const [b, q] of boxes.slice(i + 1)) if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) cross.push(`${a} × ${b}`)
      })
      const tiny = [...document.querySelectorAll("button")].filter(b => b.checkVisibility()).map(b => [b.id || b.textContent.trim() || b.dataset.tip, b.getBoundingClientRect()]).filter(([, b]) => b.width < 39.5 || b.height < 39.5).map(([n, b]) => `${n} ${b.width | 0}×${b.height | 0}`)
      const roll = document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("#actions .bar, #cast, #slots, #modes")].some(e => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1)
      // A label that does not fit its button, or a scoreboard line outside its box, also counts as overlap.
      for (const b of document.querySelectorAll("button")) if (b.checkVisibility({ visibilityProperty: true }) && b.scrollWidth > b.clientWidth + 1) cross.push(`label of ${b.id || b.textContent.trim()}`)
      for (const l of document.querySelectorAll("#derby.visible li b")) if (l.getBoundingClientRect().right > document.getElementById("derby").getBoundingClientRect().right - 4) cross.push("scoreboard overflows its box")
      return { cross, outside, tiny, roll }
    })
    check(`${moment}: no overlap, no sideways scrolling, targets ≥ 40 px`, !r.cross.length && !r.outside.length && !r.tiny.length && !r.roll, JSON.stringify(r) === '{"cross":[],"outside":[],"tiny":[],"roll":false}' ? "" : JSON.stringify(r))
  }
  const stir = async () => { await page.mouse.move(300, 300); await page.mouse.move(320, 310) }

  for (const [w, h, finger] of [[1440, 900], [1024, 700], [1728, 1000], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h }); await wait(300)
    const m = n => `${w} ${n}`, f = n => shot(`i${w}-${n}`)
    // Setup
    if (!(await ve("#cast"))) await page.click("#prepare")
    await page.click('[data-scene="frontal"]'); await wait(1500)
    let e = await v()
    check(m("pick the scene: Head-on stopped, panel open"), e.scene === "frontal" && e.waiting && (await ve("#cast")))
    check(m("before the start: a single main action, the action bar does not show"), JSON.stringify(await mainOnes()) === '["startBtn"]' && !(await ve("#actions")))
    await page.click('[data-slot="1"] [data-kind="2"]'); await wait(1200)
    check(m("change car B to an SUV"), (await cars()).some(c => c.kind === 2) || (await page.getAttribute('[data-slot="1"] [data-kind="2"]', "aria-pressed")) === "true")
    await tidy(m("prepare")); await f("1-prepare")
    // Start
    await page.click("#startBtn"); await wait(900)
    e = await v()
    check(m("start: runs and the panel collapses"), !e.waiting && !(await ve("#cast")) && (await ve("#prepare")) && (await ve("#actions")))
    check(m("during the crash the main action is Detonate"), JSON.stringify(await mainOnes()) === '["detonate"]')
    await stir(); await tidy(m("during")); await f("2-during")
    await stir(); await page.click("#slow"); await wait(200)
    check(m("Slow turns on"), (await v()).slow && (await page.getAttribute("#slow", "aria-pressed")) === "true")
    await page.click("#slow"); await wait(200)
    check(m("Slow turns off"), !(await v()).slow && (await page.getAttribute("#slow", "aria-pressed")) === "false")
    await page.keyboard.press("Space"); await wait(100)
    check(m("after the click, space belongs to the track (turns slow on)"), (await v()).slow)
    await page.keyboard.press("Space")
    // After the crash
    await wait(4500); await stir(); await wait(200)
    check(m("after the crash the highlight is Repeat"), JSON.stringify(await mainOnes()) === '["reset"]')
    await tidy(m("after")); await f("3-after")
    // Launch a car
    const n0 = (await cars()).length
    await stir(); await page.click("#launch"); await wait(200)
    check(m("Launch arms and shows the notice"), (await v()).launch && (await ve("#launcher")))
    await tidy(m("launching")); await f("4-launching")
    await page.keyboard.press("Escape"); await wait(100)
    check(m("Esc cancels the launch"), !(await v()).launch && (await cars()).length === n0)
    await page.click("#launch")
    const from = await page.evaluate(() => {
      for (let y = innerHeight * 0.62; y > innerHeight * 0.2; y -= 20) for (let x = innerWidth * 0.2; x < innerWidth * 0.6; x += 30)
        if ([0, 110].every(d => document.elementFromPoint(x + d, y)?.id === "screen")) return { x, y }
    })
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 110, from.y, { steps: 8 }); await page.mouse.up(); await wait(300)
    check(m("one drag launches a car and returns to the camera"), (await cars()).length === n0 + 1 && !(await v()).launch && !(await ve("#launcher")), `(${n0}→${(await cars()).length})`)
    // Replay
    await wait(1500); await stir(); await page.click("#replay"); await wait(1200)
    e = await v()
    check(m("replay: the bar becomes the controls, with an exit"), e.replay && (await ve("#pause")) && (await ve("#exit")) && !(await ve("#detonate")) && JSON.stringify(await mainOnes()) === '["exit"]')
    await page.click("#pause"); const t0 = (await v()).t; await wait(500)
    check(m("replay pauses"), (await v()).paused && (await v()).t === t0)
    await tidy(m("replay")); await f("5-replay")
    await page.click("#exit"); await wait(300)
    check(m("leaving the replay returns to the track"), !(await v()).replay && (await ve("#detonate")))
    // Settings and sound
    await stir(); await page.click("#gear"); await wait(200)
    await page.click('#explosions [data-mode="3"]'); await wait(100)
    check(m("explosions: always"), (await v()).explosions === 3)
    await tidy(m("settings")); await f("6-settings")
    await page.click('#explosions [data-mode="2"]'); await page.click("#sound"); await wait(150)
    check(m("sound turns on in the settings and the corner icon follows"), (await v()).sound && (await page.getAttribute("#soundQuick", "aria-pressed")) === "true")
    await page.keyboard.press("Escape")
    await page.click("#soundQuick"); await wait(150)
    check(m("the corner icon turns the sound off; settings closed"), !(await v()).sound && !(await ve("#settings")) && (await v()).explosions === 2)
    // Repeat: back to the start line and waits
    await stir(); await page.click("#reset"); await wait(500)
    e = await v()
    check(m("repeat: same scene, stopped at the start line, without the launched car, panel collapsed"), e.scene === "frontal" && e.waiting && e.cars === 2 && !(await ve("#cast")))
    check(m("waiting: the main action is Start, in the bar"), JSON.stringify(await mainOnes()) === '["startNow"]' && !(await ve("#detonate")) && !(await ve("#launch")) && !(await ve("#replay")))
    await tidy(m("waiting")); await f("7-waiting")
    // Camera
    for (const [mode, name] of [["free", "Free"], ["follow", "Follow car"], ["hood", "Hood"], ["auto", "Automatic"]]) {
      await stir(); await page.click(`[data-camera="${mode}"]`); await wait(250)
      check(m(`camera ${name}`), (await v()).mode === mode && (await page.textContent("#modeName")) === name)
    }
    // Derby with scoreboard
    await stir(); await page.click("#prepare"); await page.click('[data-scene="demolition"]'); await wait(800)
    await tidy(m("set up Derby"))
    await page.click("#startBtn"); await wait(3500); await stir(); await wait(150)
    check(m("Derby runs with a scoreboard"), !(await v()).waiting && (await ve("#derby")))
    await tidy(m("Derby")); await f("8-demolition")
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await wait(300)
  // Start is the only way to get the cars moving, in all six scenes.
  const places = async () => (await cars()).map(c => [+c.x.toFixed(3), +c.z.toFixed(3)])
  const moved = (a, b) => b.some((p, i) => a[i] && Math.hypot(p[0] - a[i][0], p[1] - a[i][1]) > 1)
  const fire = async () => (await cars()).filter(c => c.state === 1 || c.state === 2).length + (await v()).heat.filter(w => w > 0).length
  for (const scene of ["crossroads", "frontal", "pileup", "ramp", "wall", "demolition"]) {
    const m = n => `${scene}: ${n}`
    await stir(); if (!(await ve("#cast"))) await page.click("#prepare")
    await page.click(`[data-scene="${scene}"]`); await wait(900)
    const startLine = await places()
    await wait(1000)
    check(m("picked, waits stopped"), (await v()).waiting && JSON.stringify(await places()) === JSON.stringify(startLine))
    await page.click("#startBtn"); await wait(3500)
    check(m("Start gets the cars moving"), moved(startLine, await places()))
    await page.keyboard.press("KeyX"); await wait(800)
    await stir(); await page.click('[data-camera="free"]'); await page.keyboard.down("KeyA"); await wait(300); await page.keyboard.up("KeyA"); await wait(700)
    const cam = await v()
    await page.keyboard.press("KeyR"); await wait(5000)
    let e = await v()
    const after = await places()
    check(m("Repeat after the crash: 5 s with nothing moving, no fire"), e.waiting && JSON.stringify(after) === JSON.stringify(startLine) && (await fire()) === 0, JSON.stringify(after) === JSON.stringify(startLine) ? "" : JSON.stringify([startLine, after]))
    check(m("Repeat does not touch the Free camera"), e.mode === "free" && Math.hypot(...e.base.map((x, i) => x - cam.base[i])) < 0.05, JSON.stringify([cam.base, e.base]))
    await page.keyboard.press("KeyX"); await page.keyboard.press("KeyL"); await wait(300)
    check(m("stopped, X and L set nothing in motion"), (await v()).waiting && !(await v()).launch && (await fire()) === 0 && JSON.stringify(await places()) === JSON.stringify(startLine))
    await stir(); await page.click("#slow"); await page.keyboard.press("Enter"); await wait(1500)
    const middle = await places()
    check(m("Enter starts; slow motion set earlier stays on"), !(await v()).waiting && (await v()).slow && middle.some((p, i) => Math.hypot(p[0] - startLine[i][0], p[1] - startLine[i][1]) > 0.2))
    await page.keyboard.press("Enter"); await wait(400)
    check(m("starting again neither restarts nor duplicates"), moved(startLine, await places()) || (await places()).every((p, i) => Math.hypot(p[0] - startLine[i][0], p[1] - startLine[i][1]) >= Math.hypot(middle[i][0] - startLine[i][0], middle[i][1] - startLine[i][1]) - 0.3))
    check(m("same number of cars"), (await v()).cars === startLine.length || scene === "demolition")
    await page.click("#slow"); await page.click('[data-camera="auto"]')
  }
  // Follow and Hood also stay on the same car.
  await stir(); await page.click("#prepare"); await page.click('[data-scene="frontal"]'); await page.click("#startBtn"); await wait(1500)
  for (const mode of ["follow", "hood"]) {
    await stir(); await page.click(`[data-camera="${mode}"]`); await wait(200)
    const before = (await v()).car
    await page.keyboard.press("KeyR"); await wait(500)
    check(`Repeat keeps ${mode} on the same car`, (await v()).mode === mode && (await v()).car === before && (await v()).waiting)
    await page.keyboard.press("Enter"); await wait(700)
  }
  await stir(); await page.click('[data-camera="auto"]')

  // Fade and come back
  await stir(); await wait(3800)
  const op = () => page.evaluate(() => Number(getComputedStyle(document.getElementById("actions")).opacity))
  check("idle for 3 s, the interface fades", (await op()) < 0.4)
  await stir(); await wait(700)
  check("comes back when the mouse moves", (await op()) > 0.95)
  // Keyboard: Shift+Tab enters the buttons, with visible focus; Enter triggers the button, not the game.
  await page.keyboard.press("Shift+Tab")
  const focus = await page.evaluate(() => ({ tag: document.activeElement.tagName, visible: document.activeElement.matches(":focus-visible"), name: document.activeElement.id || document.activeElement.ariaLabel }))
  check("Shift+Tab moves focus to a button, visibly", focus.tag === "BUTTON" && focus.visible, focus.name)
  await page.focus("#gear"); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter"); await wait(200)
  check("Enter on the focused button triggers it", await ve("#settings"))
  await page.keyboard.press("Escape")
  const withoutName = await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => !b.textContent.trim() && !b.ariaLabel && !b.title).map(b => b.id || b.outerHTML.slice(0, 60)))
  check("every icon-only button has an aria-label", !withoutName.length, withoutName.join(" "))
  await page.keyboard.press("KeyH"); await wait(300); await shot("i-help"); await page.keyboard.press("Escape")
  console.log(failures ? `${failures} failure(s)` : "interface: all good")
}
