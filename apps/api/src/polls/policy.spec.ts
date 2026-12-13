import { describe, expect, it } from 'vitest';
import { cleanOptions, tally } from './policy.js';

describe('poll tally', () => {
  it('counts one unit one vote, and finds the leader', () => {
    const t = tally(2, [{ choice: 0, area: 100 }, { choice: 0, area: 80 }, { choice: 1, area: 300 }], [100, 80, 300, 120], false, 50);
    expect(t.options.map((o) => o.votes)).toEqual([2, 1]);
    expect(t.options[0].pct).toBe(66.7);
    expect(t.turnoutPct).toBe(75);
    expect(t.quorumMet).toBe(true);
    expect(t.leader).toBe(0);
  });
  it('weighs by area when asked: the big unit can outweigh two small ones', () => {
    const t = tally(2, [{ choice: 0, area: 100 }, { choice: 0, area: 80 }, { choice: 1, area: 300 }], [100, 80, 300, 120], true, 0);
    expect(t.leader).toBe(1);
    expect(t.options[1].pct).toBe(62.5);
    expect(t.turnoutPct).toBe(80);
  });
  it('a tie or no vote has no leader; quorum can fail', () => {
    expect(tally(2, [{ choice: 0, area: 1 }, { choice: 1, area: 1 }], [1, 1, 1, 1], false, 0).leader).toBeNull();
    const none = tally(3, [], [1, 1], false, 30);
    expect(none.leader).toBeNull();
    expect(none.quorumMet).toBe(false);
    expect(tally(2, [{ choice: 0, area: 1 }], [1, 1, 1, 1], false, 30).quorumMet).toBe(false);
  });
  it('options are trimmed, distinct, 2 to 6', () => {
    expect(cleanOptions([' بله ', 'خیر', ''])).toEqual(['بله', 'خیر']);
    expect(cleanOptions(['بله'])).toBeNull();
    expect(cleanOptions(['a', 'a'])).toBeNull();
    expect(cleanOptions(['1', '2', '3', '4', '5', '6', '7'])).toBeNull();
  });
});
