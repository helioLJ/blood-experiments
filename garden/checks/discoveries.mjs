// Goes through the five discoveries like a person would and checks that each one is marked. Also the caption.
export default async ({ page, shot, wait }) => {
  const guide = () => page.textContent("#guide b")
  const use = m => page.click(`button[data-m="${m}"]`)
  const stroke = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 45 }); await page.mouse.up() }
  await wait(2000)
  console.log("1:", await guide())
  await use(5); await stroke(500, 430, 720, 460); await wait(4000)
  console.log("2:", await guide())
  await page.click("#rain"); await wait(14000); await page.click("#rain"); await wait(3000)
  console.log("3:", await guide())
  await use(7); await stroke(40, 515, 330, 590); await wait(3000)
  console.log("4:", await guide())
  await use(7); await stroke(330, 590, 560, 640); await page.click("#rain"); await wait(7000); await page.click("#rain")
  console.log("5:", await guide())
  await page.$eval("#hour", e => { e.value = 22; e.dispatchEvent(new Event("input")) }); await wait(6500)
  console.log("end:", await guide())
  // moves the mouse over the flower band until a flower caption shows up
  await page.$eval("#hour", e => { e.value = 10; e.dispatchEvent(new Event("input")) })
  for (let x = 1240; x < 1420; x += 6) {
    for (let y = 330; y < 450; y += 12) {
      await page.mouse.move(x, y); await wait(130)
      const t = await page.$eval("#caption", e => e.hidden ? "" : e.textContent)
      if (/drink|crescendo/.test(t)) { console.log("caption:", t); await shot("d-caption"); return }
    }
  }
  console.log("caption: no flower found")
}
