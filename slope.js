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
