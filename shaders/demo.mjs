// The demo video: a tour of the gallery, a parameter, and an edit to the code that shows up live.
export const clip = [3, 7]
export default async ({ page, wait, glide, tap }) => {
  const pick = n => tap(page.getByRole("option", { name: n }), 450)
  await glide(500, 260, 900); await glide(820, 420, 1200); await glide(560, 330, 1000)
  for (const n of ["Sea of clouds", "Black hole", "Ocean at dusk", "Fractal heart", "Kaleidoscope tunnel"]) { await pick(n); await glide(500, 250, 700); await glide(760, 360, 1500) }
  await pick("Living blood"); await tap(page.getByRole("button", { name: "Edit code" })); await wait(700)
  const t = page.locator("#source"), code = await t.inputValue()
  for (const c of ["#1f6bff", "#ffb01f", "#19c37d"]) { await t.fill(code.replace("default(#d9122f)", `default(${c})`)); await wait(1500) }
  await t.fill(code); await wait(900); await tap(page.getByRole("button", { name: "Close" })); await glide(700, 300, 700); await wait(900)
}
