// The demo video: ink, toys, fire along a trail of oil, water, galaxy and surprises.
export const sound = true
export const clip = [11, 6]
export default async ({ page, wait, glide, tap, drag }) => {
  const bt = n => page.getByRole("button", { name: n }).first(), press = (n, ms = 450) => tap(bt(n), ms)
  await press("Clear"); await drag([[250, 420, 400], [500, 200, 500], [760, 480, 500], [1000, 220, 500], [820, 400, 500], [420, 350, 600]]); await wait(700)
  for (const n of [/^Ball:/, /^Boat:/]) { await press(/^Drop in:/, 350); await press(n, 350) }
  await drag([[300, 300, 400], [640, 330, 450], [980, 300, 450], [700, 220, 400]]); await wait(900)
  await press("Clear"); await press(/^Oil:/); await drag([[140, 500, 400], [440, 280, 600], [760, 460, 600], [1120, 250, 600]])
  await press(/^Fire:/, 350); await drag([[300, 390, 250], [450, 290, 500], [760, 450, 700]]); await wait(2400)
  await press(/^Water:/, 350); await drag([[240, 140, 400], [1040, 150, 900]]); await wait(1400)
  await press("Clear"); await press("Galaxy"); await glide(640, 200, 300); await wait(2600)
  await press("Blood"); await drag([[400, 380, 400], [640, 300, 500], [880, 400, 500], [640, 450, 400]]); await wait(1300)
  await press("Bonfire"); await wait(2400); await press("Beat"); await glide(640, 260, 400); await wait(4200)
}
