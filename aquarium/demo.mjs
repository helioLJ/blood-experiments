// The demo video: the reef, food, a fright, following fish, night and the engraving look.
export const clip = [14, 6]
export default async ({ page, wait, glide, tap, drag }) => {
  const button = (t, ms) => tap(page.getByRole("button", { name: t, exact: true }), ms)
  const follow = (band, n = 0) => page.evaluate(([b, n]) => window.__aquarium.follow(window.__aquarium.bands[b][0] + n), [band, n])
  await wait(1200); await drag([[820, 300, 900], [560, 330, 1500], [700, 300, 900]]); await wait(400)
  await button("attract"); await tap([560, 200], 500); await wait(300); await tap([640, 220], 300); await wait(3200)
  await button("scatter", 500); await glide(860, 280, 500); await page.mouse.dblclick(860, 280); await wait(2400)
  await follow(3); await glide(1230, 60, 500); await wait(3600)
  await follow(7); await wait(3800)
  await page.keyboard.press("Escape"); await wait(500); await button("Night", 700); await glide(1230, 60, 500); await wait(3600)
  await button("Blood", 600); await glide(1230, 60, 500); await wait(1800); await follow(6); await wait(3600)
}
