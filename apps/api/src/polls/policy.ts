/** Pure rules for «رأی‌گیری»: tallies, quorum and the outcome. Kept free of the database so they are easy to test. */

export interface Ballot { choice: number; area: number }
export interface Tally {
  /** per option: votes (units) and weight (units or m²) */
  options: { votes: number; weight: number; pct: number }[];
  voted: number;
  eligible: number;
  votedWeight: number;
  eligibleWeight: number;
  /** share of eligible weight that voted, 0–100 */
  turnoutPct: number;
  quorumMet: boolean;
  /** index of the winning option, or null on a tie or with no votes */
  leader: number | null;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export function tally(optionCount: number, ballots: Ballot[], eligibleAreas: number[], byArea: boolean, quorumPct: number): Tally {
  const w = (b: { area: number }) => (byArea ? b.area : 1);
  const options = Array.from({ length: optionCount }, () => ({ votes: 0, weight: 0, pct: 0 }));
  for (const b of ballots) {
    if (b.choice < 0 || b.choice >= optionCount) continue;
    options[b.choice].votes += 1;
    options[b.choice].weight += w(b);
  }
  const votedWeight = options.reduce((s, o) => s + o.weight, 0);
  for (const o of options) o.pct = votedWeight ? round1((o.weight / votedWeight) * 100) : 0;
  const eligibleWeight = eligibleAreas.reduce((s, a) => s + (byArea ? a : 1), 0);
  const turnoutPct = eligibleWeight ? round1((votedWeight / eligibleWeight) * 100) : 0;
  const top = Math.max(0, ...options.map((o) => o.weight));
  const leaders = options.map((o, i) => (o.weight === top && top > 0 ? i : -1)).filter((i) => i >= 0);
  return {
    options,
    voted: ballots.length,
    eligible: eligibleAreas.length,
    votedWeight: round1(votedWeight),
    eligibleWeight: round1(eligibleWeight),
    turnoutPct,
    quorumMet: turnoutPct >= quorumPct,
    leader: leaders.length === 1 ? leaders[0] : null,
  };
}

/** Clean option labels: trimmed, no blanks, no duplicates, 2 to 6 of them. */
export function cleanOptions(raw: string[] | undefined): string[] | null {
  const list = (raw ?? []).map((s) => s.trim()).filter(Boolean);
  if (list.length < 2 || list.length > 6) return null;
  if (new Set(list).size !== list.length) return null;
  if (list.some((s) => s.length > 80)) return null;
  return list;
}

export const YES_NO = ['موافقم', 'مخالفم'];
