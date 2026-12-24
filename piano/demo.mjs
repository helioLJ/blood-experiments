// The demo video: the concert, playing along, and the storm of the Moonlight finale.
export const sound = true
export const clip = [24, 6]
export default async ({ page, wait, glide, tap, middle }) => {
  const seek = async f => { await glide(640, 300, 200); const b = await page.locator("#bar").boundingBox(); await tap([b.x + b.width * f, b.y + b.height / 2], 500) }
  await glide(640, 420, 700); await wait(500); await tap("#listen"); await wait(300); await glide(1200, 420, 700); await wait(9500)
  await tap("#pieces button:nth-child(3)", 700); await glide(1200, 420, 600); await wait(7000)
  await tap("#pieces button:nth-child(4)", 700); await glide(1200, 420, 600); await wait(8000); await seek(0.42); await glide(1200, 420, 600); await wait(6500)
}
