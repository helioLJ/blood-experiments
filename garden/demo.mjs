// The demo video: plant, rain, a wildfire, put it out, and night with fireflies.
export const clip = [18, 6]
export default async ({ page, wait, glide, tap, drag }) => {
  const use = m => tap(`button[data-m="${m}"]`, 450)
  const hour = async (from, to, ms) => { for (let i = 0; i <= 60; i++) { await page.$eval("#hour", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")) }, from + (to - from) * i / 60); await wait(ms / 60) } }
  await glide(560, 250, 1200); await wait(500)
  await use(5); await drag([[90, 330, 600], [260, 380, 900], [480, 420, 1000], [610, 440, 500]]); await wait(300)
  await tap("#rain"); await glide(640, 300, 700); await wait(6500); await tap("#rain"); await wait(800)
  await use(7); await drag([[1090, 470, 600], [1180, 440, 700], [1250, 420, 500]]); await wait(3200)
  await use(4); await drag([[1030, 260, 500], [1240, 240, 900], [1060, 280, 900], [1230, 300, 800]]); await wait(900)
  await glide(700, 200, 600); await hour(12, 19, 2600); await wait(700); await hour(19, 23, 1800); await wait(6000)
}
