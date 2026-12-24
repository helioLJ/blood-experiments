// Small discoveries, one at a time. Each one is checked off when it really happens
// in the world (the counters come from Blood).
const SPROUTS = 8, BURNED = 9, ERASED = 10
export function discoveries({ el, counter, lakeFull, raining, night }) {
  const used = new Set()
  let step = 0, base = 0, wait = 0, hard = 0
  const LIST = [
    { title: "Plant seeds in moist soil", tip: "Pick Seed and drop some over the ground.", count: SPROUTS, done: () => used.has(5) && counter(SPROUTS) > base },
    { title: "Fill the lake with rain", tip: "Turn on Rain and watch the level rise.", weather: raining, done: () => hard > 2 && lakeFull() },
    { title: "Set the grass on fire", tip: "Pick Fire and drag close to the ground.", count: BURNED, done: () => used.has(7) && counter(BURNED) > base + 15 },
    { title: "Put the fire out with water", tip: "Light it, then pour Water (or Rain) on top.", count: ERASED, done: () => (used.has(4) || raining()) && counter(ERASED) > base + 3 },
    { title: "Wait for night and the fireflies", tip: "Or drag the time slider until it is night.", weather: night, done: () => hard > 3 },
  ]
  function show() {
    const d = LIST[step]
    el.innerHTML = d
      ? `<small>Discovery ${step + 1} of ${LIST.length}</small><b><i></i>${d.title}</b><span>${d.tip}</span>`
      : `<small>All discovered</small><b><i></i>The garden is yours</b><span>The rules live in materials.blood.</span>`
    el.classList.toggle("done", !d)
    base = d?.count !== undefined ? counter(d.count) : 0
    hard = 0
  }
  show()
  return {
    painted: m => void used.add(m),
    reset() { used.clear(); step = 0; wait = 0; el.hidden = false; show() },
    frame(dt) {
      if (step >= LIST.length) { wait += dt; if (wait > 9) el.hidden = true; return }
      if (wait > 0) {
        wait -= dt
        if (wait <= 0) { step++; wait = 0; used.clear(); show() }
        return
      }
      const d = LIST[step]
      // "hard" counts how long the rain or the night has lasted.
      if (d.weather) hard = d.weather() ? hard + dt : 0
      if (d.done()) { wait = 2.2; el.classList.add("done") }
    },
  }
}
