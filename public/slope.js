// Turns a trail's elevation profile into the numbers people compare trails by.

const FEET = 3.28084;

/** Stats for a line trail: feet, and grade in percent. The profile is returned running downhill. */
export function lineStats({ elev, length }) {
  if (!elev || elev.length < 2 || !length) return null;
  const down = elev[0] >= elev.at(-1) ? elev : [...elev].reverse();
  const step = length / (down.length - 1);
  const drop = Math.max(...down) - Math.min(...down);
  // Steepest stretch of about 100 m, so one noisy point can't set it.
  const span = Math.min(down.length - 1, Math.max(1, Math.round(100 / step)));
  let steepest = 0;
  for (let i = 0; i + span < down.length; i++) steepest = Math.max(steepest, (down[i] - down[i + span]) / (span * step));
  return {
    down, length: Math.round(length * FEET), drop: Math.round(drop * FEET),
    average: Math.round((Math.max(0, down[0] - down.at(-1)) / length) * 100), steepest: Math.round(steepest * 100),
  };
}

export const degrees = (percent) => Math.round((Math.atan(percent / 100) * 180) / Math.PI);
export const feet = (m) => Math.round(m * FEET);

/**
 * Which way is up the mountain, as a compass bearing: the average direction of its
 * trails from bottom to top, each counted by its drop so flat connecting trails matter
 * little. `share` is how much of that skiing runs down the map once this way is at the top.
 */
export function uphill(trails) {
  const climbs = [];
  for (const { area, elev, line } of trails) {
    if (area || !elev || elev.length < 2) continue;
    const [low, high] = elev[0] < elev.at(-1) ? [line[0], line.at(-1)] : [line.at(-1), line[0]];
    const x = (high[0] - low[0]) * Math.cos((low[1] * Math.PI) / 180), y = high[1] - low[1];
    const far = Math.hypot(x, y);
    if (far) climbs.push({ x: x / far, y: y / far, drop: Math.abs(elev[0] - elev.at(-1)) });
  }
  const add = (of) => climbs.reduce((s, c) => s + of(c) * c.drop, 0);
  const x = add((c) => c.x), y = add((c) => c.y);
  if (!Math.hypot(x, y)) return { bearing: 0, share: 0 };
  return { bearing: (Math.atan2(x, y) * 180) / Math.PI, share: add((c) => Number(c.x * x + c.y * y > 0)) / add(() => 1) };
}
