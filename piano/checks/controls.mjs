// Exercises the controls: seeking in the bar, pause, tempo, end of piece, mouse, touch and small screen.
export default async ({ page, shot, wait }) => {
  const le = () => page.evaluate(() => [document.getElementById("title").textContent, document.getElementById("sub").textContent.slice(0, 14), document.getElementById("now").textContent, document.getElementById("end").textContent].join(" | "))
  const bar = async f => { await page.mouse.move(300, 500); await page.mouse.move(320, 520); await wait(120); const r = await page.locator("#bar").boundingBox(); await page.mouse.click(r.x + r.width * f, r.y + r.height / 2) }
  await page.click("#listen"); await wait(2000); console.log("playing", await le())
  await bar(0.5); await wait(1500); console.log("seek 50%", await le()); await shot("c1-middle")
  await page.keyboard.press("Space"); const a = await le(); await wait(1500); console.log("pause", a, "=>", await le())
  await page.keyboard.press("Space"); await page.selectOption("#vel", "1.5"); const t0 = await le(); await wait(4000); console.log("1.5x for 4 s", t0, "=>", await le())
  await page.selectOption("#vel", "1"); await bar(0.985); await wait(7000); console.log("end of piece: moved on to", await le())
  await page.mouse.move(700, 870); await page.mouse.down(); await wait(150); await page.mouse.move(820, 870, { steps: 12 }); await wait(150); await shot("c2-glissando"); await page.mouse.up()
  await page.setViewportSize({ width: 1024, height: 700 }); await page.click("#pieces button:nth-child(4)"); await bar(0.4); await wait(4000); await shot("c3-small")
  await page.setViewportSize({ width: 390, height: 780 }); await wait(1500); await shot("c4-phone")
}
