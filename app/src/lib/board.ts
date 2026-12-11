// Shared shapes and math for Duels and Races. Pricing reuses the Pango spread (lib/pricing.ts) with a
// market-cap ratio, or a race index, as the underlying instead of a price.
import { payoutAt, quote, realizedVol, type Side } from "./pricing";

export interface BoardCoin { id: string; symbol: string; name: string; image: string; rank: number; marketCap: number }
/** challenger sits one place below leader on CoinGecko; ratio = challenger cap / leader cap (below 1). */
export interface Duel { id: string; challenger: BoardCoin; leader: BoardCoin; ratio: number }
export interface Series { t: number[]; v: number[] }
/** lines[i][k]: field[i]'s market cap at t[k] divided by its cap at race start. */
export interface Race { category: string; start: number; end: number; field: BoardCoin[]; t: number[]; lines: number[][]; base: number[] }
export interface Live { t: number; caps: Record<string, number> }

/** A token's race index: its growth divided by the field's average growth (1 = keeping pace). */
export function raceIndex(r: Race, k = r.t.length - 1) {
  const growth = r.lines.map((l) => l[k] ?? 1);
  const avg = growth.reduce((a, b) => a + b, 0) / (growth.length || 1);
  return growth.map((g) => g / avg);
}

export function raceIndexSeries(r: Race, i: number) {
  return r.t.map((_, k) => raceIndex(r, k)[i]);
}

/** Annualized vol of an hourly series; floor keeps quiet pairs from pricing near zero. */
export const hourlyVol = (v: number[]) => Math.max(realizedVol(v, 36e5), 0.15);

/** Leverage that makes a normal day move the stake about 25%. */
export function suggestedLev(vol: number) {
  const daily = vol / Math.sqrt(365);
  return Math.max(2, Math.min(10, Math.round(0.25 / daily)));
}

export const ROUNDS = [
  { id: "5m", label: "5 min", days: 5 / 1440, note: "demo" },
  { id: "1d", label: "1 day", days: 1 },
  { id: "1w", label: "1 week", days: 7 },
] as const;
export type RoundId = (typeof ROUNDS)[number]["id"];

export interface Bet {
  id: string;
  kind: "duel" | "race";
  market: string; // duel id, or race category
  pick: string; // coin id the bet is about (duel challenger, or race pick)
  title: string;
  side: Side;
  lev: number;
  stake: number;
  entry: number;
  floor: number;
  cap: number;
  q: number;
  openedAt: number;
  expiresAt: number;
  settled?: { at: number; value: number; payout: number };
}

export function openBet(p: Omit<Bet, "id" | "floor" | "cap" | "q" | "openedAt" | "expiresAt" | "settled"> & { days: number; vol: number }): Bet {
  const q = quote(p.side, p.entry, p.lev, p.days, p.stake, p.vol);
  const now = Date.now();
  const { days, vol, ...rest } = p;
  void vol;
  return { ...rest, id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, floor: q.floor, cap: q.cap, q: q.q, openedAt: now, expiresAt: now + days * 864e5 };
}

export const settleBet = (b: Bet, value: number): Bet => ({ ...b, settled: { at: Date.now(), value, payout: payoutAt(b.side, b.q, b.floor, b.cap, value) } });

/**
 * The bet's underlying right now. Duels: challenger cap / leader cap from `caps` (latest CoinGecko market caps
 * of the bet's own two coins), else from the live duel list. Races: the pick's race index.
 */
export function currentValue(b: Bet, duels: Duel[] | null, race: Race | null, caps: Record<string, number> = {}): number | null {
  if (b.kind === "duel") {
    const [a, l] = b.market.split("--");
    if (caps[a] && caps[l]) return caps[a] / caps[l];
    return duels?.find((d) => d.id === b.market)?.ratio ?? null;
  }
  if (!race || race.category !== b.market) return null;
  const i = race.field.findIndex((c) => c.id === b.pick);
  return i < 0 ? null : raceIndex(race)[i];
}

export async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j as T;
}
