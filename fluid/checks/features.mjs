// The new features, used like a person would: release, throw, reactions, loop, beat, surprise.
export default async ({ page, shot, wait }) => {
  const { width: L, height: A } = page.viewportSize()
  const remove = async (pts, ms = 500) => {
    await page.mouse.move(pts[0][0] * L, pts[0][1] * A); await page.mouse.down()
    const n = Math.round(ms / 16)
    for (let i = 1; i <= n; i++) {
      const u = i / n * (pts.length - 1), k = Math.min(Math.floor(u), pts.length - 2), s = u - k
      await page.mouse.move((pts[k][0] + (pts[k + 1][0] - pts[k][0]) * s) * L, (pts[k][1] + (pts[k + 1][1] - pts[k][1]) * s) * A)
      await wait(16)
    }
    await page.mouse.up()
  }
  const bt = n => page.getByRole("button", { name: n }).first()
  const press = async n => { await page.mouse.move(L / 2, A / 2); await bt(n).click() }
  await wait(800)
  await press("Clear"); await wait(400)
  for (const name of [/^Ball:/, /^Leaf:/, /^Boat:/]) { await press(/^Drop in:/); await bt(name).click(); await wait(100) }
  await press(/^Drop in:/); await bt(/^Emitter:/).click()
  await press(/^Drop in:/); await bt(/^Fan:/).click()
  await wait(1500)
  const b = await page.locator(".toy").first().boundingBox()
  if (b) { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); for (let i = 1; i <= 12; i++) { await page.mouse.move(b.x + i * 22, b.y - i * 9); await wait(16) } await page.mouse.up() }
  await wait(500); await shot("n1-toys")
  console.log("toys", await page.locator(".toy").count(), "sources", await page.locator(".source").count())
  await page.mouse.move(L / 2, A / 2); await bt(/^Ice:/).hover(); await wait(300); await shot("n2-tip")
  await press("Clear"); await press(/^Oil:/); await remove([[0.12, 0.7], [0.4, 0.4], [0.65, 0.65], [0.88, 0.35]], 1200)
  await press(/^Fire:/); await remove([[0.12, 0.7], [0.17, 0.66]], 250); await wait(500); await shot("n3-fuse"); await wait(900); await shot("n4-fuse2")
  await press(/^Water:/); await remove([[0.2, 0.15], [0.8, 0.18]], 900); await wait(900); await shot("n5-water-erase")
  await press("Clear"); await press(/^Ink:/); await press("Record gesture"); await remove([[0.3, 0.5], [0.4, 0.3], [0.5, 0.5], [0.4, 0.7], [0.3, 0.5]], 900); await press("Stop and loop")
  await press("Record gesture"); await remove([[0.7, 0.3], [0.62, 0.55], [0.75, 0.7]], 700); await press("Stop and loop")
  await wait(3500); await shot("n6-loop")
  await press(/^Erase loops/); await press("Clear"); await press("Beat"); await wait(3200); await shot("n7-hit"); await press("Beat")
  for (let i = 1; i <= 6; i++) { await press("Surprise"); await wait(i === 6 ? 2500 : 3600); await shot(`s${i}`) }
}
