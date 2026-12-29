export function previewBalance(owed: bigint, reported: string) {
  const net = owed - BigInt(reported);
  return { debt: net > 0n ? net : 0n, credit: net < 0n ? -net : 0n };
}

export function prorateRial(amount: bigint, days: number, previous: number) {
  if (amount < 0n || !Number.isInteger(days) || days < 29 || days > 31 ||
      !Number.isInteger(previous) || previous < 0 || previous > days) throw new RangeError();
  const first = (amount * BigInt(previous) + BigInt(Math.floor(days / 2))) / BigInt(days);
  return [first, amount - first];
}
