// Position payoff, the same formula as programs/shachi (payout = net stake x clamp(1 + lev x move, 0, 4)):
// you can lose at most your stake and win at most 3x it. The vault keeps a 0.4% open fee.
export type Side = "long" | "short";

export const FEE = 0.004;
export const MAX_MULT = 4;
export const YEAR_MS = 365 * 864e5;

export const netOf = (stake: number) => stake * (1 - FEE);

export function payout(side: Side, lev: number, net: number, entry: number, value: number) {
  const move = (value / entry - 1) * (side === "long" ? 1 : -1);
  return net * Math.min(Math.max(1 + lev * move, 0), MAX_MULT);
}

/** Annualized realized vol from closes sampled every `stepMs`. */
export function realizedVol(closes: number[], stepMs: number) {
  if (closes.length < 3) return 0;
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) r.push(Math.log(closes[i] / closes[i - 1]));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const varc = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(varc * (YEAR_MS / stepMs));
}
