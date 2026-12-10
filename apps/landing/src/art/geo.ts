/** Where the owners' cities sit on the map (Toronto, Vancouver, London, Hamburg, Dubai, Sydney), and Tehran. */
export type Pt = readonly [number, number];
export const CITIES: readonly Pt[] = [
  [150, 150],
  [60, 175],
  [380, 110],
  [455, 100],
  [705, 235],
  [930, 285],
];
export const TEHRAN: Pt = [650, 175];
/** Control point of the arc from Tehran to a city. */
export const ctrl = (c: Pt): Pt => [(c[0] + TEHRAN[0]) / 2, Math.min(c[1], TEHRAN[1]) - 110];
