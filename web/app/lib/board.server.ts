import "./env.server";
import type { BoardCoin, Duel, Race, Series } from "./board";

// CoinGecko is the only data source for Duels and Races: ranks, market caps and their history.
const pro = process.env.COINGECKO_PRO_API_KEY;
const HOST = pro ? "https://pro-api.coingecko.com" : "https://api.coingecko.com";

async function gecko<T>(path: string): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (pro) headers["x-cg-pro-api-key"] = pro;
  else if (process.env.COINGECKO_API_KEY) headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
  const res = await fetch(`${HOST}/api/v3${path}`, { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} ${path.split("?")[0]}`);
  return (await res.json()) as T;
}

// ponytail: per-isolate memory cache; serves stale data when CoinGecko rate-limits. Move to KV if isolates churn.
const memo = new Map<string, { at: number; v: unknown }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T;
  try {
    const v = await load();
    memo.set(key, { at: Date.now(), v });
    return v;
  } catch (e) {
    if (hit) return hit.v as T;
    throw e;
  }
}

interface Market { id: string; symbol: string; name: string; image: string; market_cap: number | null; market_cap_rank: number | null; current_price: number; total_volume?: number | null }
const toCoin = (m: Market): BoardCoin => ({ id: m.id, symbol: m.symbol.toUpperCase(), name: m.name, image: m.image.replace("/large/", "/small/"), rank: m.market_cap_rank ?? 0, marketCap: m.market_cap ?? 0, volume: m.total_volume ?? undefined });

// Stablecoins, wrapped/staked copies and fund tokens barely move against each other, so they make dead duels.
// ponytail: name heuristic; switch to CoinGecko category filters if it lets something dull through.
const DULL = /usd|eur|dollar|stable|wrapped|staked|bridged|steth|weth|eeth|btcb|cbbtc|wbt|whitebit|fund|treasury|bill|clo|yield|gold|paxg|xaut|gho|usyc|ustb|eutbl|tokeni/i;
const dull = (m: Market) => DULL.test(`${m.id} ${m.symbol} ${m.name}`) || Math.abs(m.current_price - 1) < 0.03;
// Symbols outside plain ASCII are hard to read in a market list.
const readable = (m: Market) => /^[\x20-\x7e]+$/.test(m.symbol);

const MAX_GAP = 0.05;

const LISTED = 20;

/**
 * Duels: neighbours on the CoinGecko top 100 within 5% (the lower one is the challenger), plus every id in
 * `keep`: pairs with an open position stay listed until that position's round ends, even if they stop being
 * neighbours.
 */
export const getDuels = (keep: string[] = []) =>
  cached(`duels:${[...keep].sort().join(",")}`, 120e3, async (): Promise<Duel[]> => {
    const rows = await gecko<Market[]>("/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1");
    const live = rows.filter((m) => (m.market_cap ?? 0) > 0 && !dull(m) && readable(m));
    const byId = new Map(rows.map((m) => [m.id, m]));
    const fresh: string[] = [];
    for (let i = 0; i + 1 < live.length; i++) {
      const top = live[i], low = live[i + 1];
      if (1 - (low.market_cap ?? 0) / (top.market_cap ?? 1) > MAX_GAP) continue;
      fresh.push(`${low.id}--${top.id}`);
    }
    const closest = fresh.slice().sort((x, y) => gapOf(x) - gapOf(y)).slice(0, LISTED);
    const ids = [...new Set([...closest, ...keep])].filter((id) => id.split("--").length === 2 && id.split("--").every((c) => ID.test(c)));

    // coins that fell out of the top 100 still need a current market cap
    const missing = [...new Set(ids.flatMap((id) => id.split("--")))].filter((c) => !byId.has(c));
    if (missing.length) for (const m of await gecko<Market[]>(`/coins/markets?vs_currency=usd&ids=${missing.join(",")}`)) byId.set(m.id, m);

    const duels: Duel[] = [];
    for (const id of ids) {
      const [c, l] = id.split("--").map((x) => byId.get(x));
      if (!c?.market_cap || !l?.market_cap) continue;
      duels.push({ id, challenger: toCoin(c), leader: toCoin(l), ratio: c.market_cap / l.market_cap });
    }
    return duels.sort((a, b) => Math.abs(1 - a.ratio) - Math.abs(1 - b.ratio));

    function gapOf(id: string) {
      const [c, l] = id.split("--").map((x) => byId.get(x)!);
      return 1 - (c.market_cap ?? 0) / (l.market_cap ?? 1);
    }
  });

const ID = /^[a-z0-9-]{1,80}$/;

/** Hourly market caps for one coin, last `days` days. */
const caps = (id: string, days: number) =>
  cached(`caps:${id}:${days}`, 600e3, async () => {
    if (!ID.test(id)) throw new Error("bad coin id");
    const r = await gecko<{ market_caps: [number, number][] }>(`/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
    return r.market_caps.filter(([, v]) => v > 0);
  });

/** Hourly caps for `days`, with the last 24h at CoinGecko's 5-minute resolution. */
async function capsFine(id: string, days: number) {
  const [coarse, fine] = await Promise.all([caps(id, days), caps(id, 1)]);
  const cut = fine[0]?.[0] ?? Infinity;
  return [...coarse.filter(([t]) => t < cut), ...fine];
}

/** Market-cap ratio challenger / leader: hourly over 30 days, every 5 minutes over the last day. */
export async function duelSeries(challenger: string, leader: string): Promise<Series> {
  const [a, b] = await Promise.all([capsFine(challenger, 30), capsFine(leader, 30)]);
  // pair each point with the other coin's nearest point within 3 minutes (both series share CoinGecko's grid)
  const t: number[] = [], v: number[] = [];
  let j = 0;
  for (const [ta, va] of a) {
    while (j + 1 < b.length && Math.abs(b[j + 1][0] - ta) <= Math.abs(b[j][0] - ta)) j++;
    if (b[j] && Math.abs(b[j][0] - ta) <= 18e4) { t.push(ta); v.push(va / b[j][1]); }
  }
  return { t, v };
}

const RACE_CATEGORY = { id: "solana-meme-coins", label: "Solana Meme" };
const WEEK = 7 * 864e5;

/** This week's race: the top 4 of a CoinGecko category, each token's market cap indexed to Monday 00:00 UTC. */
export const getRace = () =>
  cached("race", 300e3, async (): Promise<Race> => {
    const rows = await gecko<Market[]>(`/coins/markets?vs_currency=usd&category=${RACE_CATEGORY.id}&order=market_cap_desc&per_page=4&page=1`);
    const field = rows.map(toCoin);
    const now = Date.now();
    const day = new Date(now).getUTCDay();
    const start = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate()) - ((day + 6) % 7) * 864e5;
    const hist = await Promise.all(field.map((c) => capsFine(c.id, 7)));
    const t = hist[0].filter(([ts]) => ts >= start).map(([ts]) => ts);
    const near = (h: [number, number][], ts: number) => h.reduce((best, p) => (Math.abs(p[0] - ts) < Math.abs(best[0] - ts) ? p : best))[1];
    const base = hist.map((h) => near(h, start));
    const lines = hist.map((h, i) => t.map((ts) => near(h, ts) / base[i]));
    return { category: RACE_CATEGORY.label, start, end: start + WEEK, field, t, lines, base };
  });

/** Latest market caps for a few coins; the live tail of every chart. */
export const liveCaps = (ids: string[]) =>
  cached(`live:${ids.join(",")}`, 15e3, async () => {
    if (!ids.length || ids.length > 8 || !ids.every((id) => ID.test(id))) throw new Error("bad coin ids");
    const r = await gecko<Record<string, { usd_market_cap?: number }>>(`/simple/price?ids=${ids.join(",")}&vs_currencies=usd&include_market_cap=true&precision=full`);
    const caps: Record<string, number> = {};
    for (const id of ids) if (r[id]?.usd_market_cap) caps[id] = r[id].usd_market_cap!;
    return { t: Date.now(), caps };
  });
