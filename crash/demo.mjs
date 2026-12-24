// The demo video: head-on crash, the truck losing its cargo, slow-motion replay, explosion and derby.
export const sound = true
export const clip = [4, 7]
export const setup = async ({ page }) => { await page.waitForFunction(() => window.crash?.ready); await page.click('[data-scene="frontal"]') }
export default async ({ page, wait, glide, tap, drag }) => {
  const scene = async n => { if (!(await page.locator("#cast").isVisible())) await tap("#prepare", 400); await tap(`[data-scene="${n}"]`, 450); await wait(300) }
  await wait(400); await tap("#soundQuick", 500).catch(() => {}); await tap('[data-slot="1"] [data-kind="3"]', 500); await wait(400)
  await tap("#startBtn", 400); await glide(760, 250, 400); await wait(3600)
  await drag([[760, 300, 200], [520, 330, 1100], [600, 290, 500]]); await wait(300); await page.keyboard.press("x"); await wait(3200); await page.keyboard.press("c")
  await scene("pileup"); await tap("#startBtn", 400); await glide(760, 250, 400); await wait(5000)
  await scene("ramp"); await tap("#startBtn", 400); await glide(760, 250, 400); await wait(4600)
  await scene("demolition"); await tap("#startBtn", 400); await glide(900, 250, 400); await wait(9000)
}
