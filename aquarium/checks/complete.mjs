// Shot script: both looks, food, tapping the glass, chase and night.
export default async ({ page, shot, wait }) => {
  const button = t => page.getByRole("button", { name: t, exact: true }).click()
  const far = () => page.mouse.move(1435, 5)
  await wait(2500); await shot("01-reef")
  await button("attract"); await page.mouse.click(560, 230); await wait(3000); await shot("02-food")
  await button("scatter"); await page.mouse.dblclick(900, 260); await wait(380); await shot("03-hit")
  await page.mouse.move(700, 450); await page.mouse.down(); await page.mouse.move(980, 400, { steps: 8 }); await page.mouse.up(); await far(); await wait(1200); await shot("04-orbit")
  await page.evaluate(() => { const a = window.__aquarium; a.cam.yaw = 0; a.cam.vy = 0; a.cam.pitch = 0.11; a.follow(a.bands[3][0]) }); await wait(3000); await shot("05-follow-clownfish")
  await page.evaluate(() => { const a = window.__aquarium; a.follow(a.bands[5][0]) }); await wait(3000); await shot("06-follow-veil")
  await page.keyboard.press("Escape"); await button("Night"); await wait(2500); await shot("07-night")
  await button("Blood"); await wait(1500); await shot("08-blood-night")
  await button("Day"); await wait(2500); await shot("09-blood")
  await page.evaluate(() => { const a = window.__aquarium; a.follow(a.bands[4][0]) }); await wait(3000); await shot("10-blood-follow")
  await page.evaluate(() => { const a = window.__aquarium; a.follow(a.bands[6][0]) }); await wait(3000); await shot("11-blood-shark")
}
