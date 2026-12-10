export type Rnd = () => number;
/** Seeded generator, so the server and every visitor draw the same picture. */
export function rng(seed: number): Rnd {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
