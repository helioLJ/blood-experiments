// Game icons: a 24 grid, a single stroke (color, thickness and caps come from the `.ic` CSS).
const c = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
const DRAWINGS = {
  // Scenes
  crossroads: "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6",
  frontal: "M2 12h7M6 9l3 3-3 3M22 12h-7M18 9l-3 3 3 3M12 3v4M12 17v4",
  pileup: "M2 10h5v6H2zM9.5 10h5v6h-5zM17 10h5v6h-5zM7 7l1.2 1.2M17 7l-1.2 1.2M12 5.5v2",
  ramp: "M2 20h20M3 20l9-6v6M12 10c2.5-5 7-5 8.5 2M21.5 8l-1 4.3-4-1",
  wall: "M14 4h8v16h-8zM14 9.3h8M14 14.7h8M18 4v5.3M18 14.7V20M2 12h8M7 9l3 3-3 3",
  demolition: "M12 2l2 5.5 5.5-2.5-2.5 5.5 5 2-5.5 2 2.5 5.5-5-2.5L12 22l-2-4.5-5.5 2.5 2.5-5.5-5-2 5.5-2L5 5l5 2.5z",
  // Actions
  repeat: "M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 3v4.5H9",
  detonate: c(10.5, 14.5, 6.5) + "M15 10l2.5-2.5c1-1 2-1 2.5 0M19.5 2.5v2.2M23 6h-2.2M22 3l-1.3 1.3M8 12.5a3 3 0 0 1 2.5-1.5",
  launch: "M3 18v-4l3-4h7l4 4h4v4h-2M15 18H9M5 18H3" + c(7, 18, 2) + c(17, 18, 2) + "M6 5h11M14 2l3 3-3 3",
  slowmo: "M6 3h12M6 21h12M7.5 3c0 5 9 6 9 9s-9 4-9 9M16.5 3c0 5-9 6-9 9s9 4 9 9",
  replay: "M11.5 6.5L3 12l8.5 5.5zM21 6.5L12.5 12l8.5 5.5z",
  pauseIt: "M8.5 5v14M15.5 5v14",
  resume: "M7 4.5l12 7.5-12 7.5z",
  exit: "M6 6l12 12M18 6L6 18",
  // Cameras
  auto: "M3 8h12v11H3zM15 12l6-3.5v10L15 15M3 8l1.5-4 12-1L15 8M8 4l2.5 4",
  free: "M12 2.5v19M2.5 12h19M9 5.5l3-3 3 3M9 18.5l3 3 3-3M5.5 9l-3 3 3 3M18.5 9l3 3-3 3",
  follow: c(12, 12, 7) + c(12, 12, 1.5) + "M12 2v5M12 17v5M2 12h5M17 12h5",
  hood: c(12, 12, 9) + c(12, 12, 2.5) + "M3.3 10.5l6.3 1M20.7 10.5l-6.3 1M12 14.5V21",
  recenter: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" + c(12, 12, 2.5),
  // Corners
  settings: c(12, 12, 3) + "M10.3 2.5h3.4l.5 2.7 2 1.2 2.6-1 1.7 3-2.1 1.8v2.4l2.1 1.8-1.7 3-2.6-1-2 1.2-.5 2.7h-3.4l-.5-2.7-2-1.2-2.6 1-1.7-3 2.1-1.8v-2.4L3.5 8.4l1.7-3 2.6 1 2-1.2z",
  sound: "M4 9h4l5-4.5v15L8 15H4zM16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11",
  muted: "M4 9h4l5-4.5v15L8 15H4zM16.5 9.5l5 5M21.5 9.5l-5 5",
  help: "M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.200-1.5 2.300v.5M12 19v.1",
  open: "M6 9l6 6 6-6",
}
export function icon(svg, name) {
  if (svg.dataset.drawn === name) return
  svg.dataset.drawn = name
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.innerHTML = `<path d="${DRAWINGS[name]}"/>`
}
export const drawIcons = root => { for (const s of root.querySelectorAll("svg[data-ic]")) icon(s, s.dataset.ic) }
