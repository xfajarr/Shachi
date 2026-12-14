
// ponytail: paper bets in localStorage until the CoinGecko oracle market ships on-chain; same Bet shape then.
import { useEffect, useState, useSyncExternalStore } from "react";
import { currentValue, getJson, settleBet, type Bet, type Duel, type Race, type Series } from "./board";

const KEY = "shachi:bets:v1";
const START = 1000;

interface Book { balance: number; bets: Bet[] }
/** The last position that settled, for the win / loss card. */
export interface Result { id: string; title: string; pnl: number }

// One book shared by every component (top bar balance, ticket, positions), saved to localStorage.
const EMPTY: Book = { balance: START, bets: [] };
let book: Book = EMPTY;
let result: Result | null = null;
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Book | null;
    if (v && Array.isArray(v.bets) && typeof v.balance === "number") book = v;
  } catch {}
}
function save(next: Book) {
  book = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  emit();
}
const subscribe = (f: () => void) => { load(); subs.add(f); if (book !== EMPTY) queueMicrotask(f); return () => subs.delete(f); };

export const place = (bet: Bet) => save({ balance: book.balance - bet.stake, bets: [bet, ...book.bets] });
export function settle(id: string, value: number) {
  const bet = book.bets.find((x) => x.id === id);
  if (!bet || bet.settled) return;
  const done = settleBet(bet, value);
  result = { id, title: bet.title, pnl: done.settled!.payout - bet.stake };
  save({ balance: book.balance + done.settled!.payout, bets: book.bets.map((x) => (x.id === id ? done : x)) });
}
export const reset = () => save(EMPTY);
export const dismissResult = () => { result = null; emit(); };

export function useBets() {
  const b = useSyncExternalStore(subscribe, () => book, () => EMPTY);
  const r = useSyncExternalStore(subscribe, () => result, () => null);
  return { ...b, result: r, place, settle, reset };
}

const pending = new Set<string>();

/** Duel ids with open positions, for /api/board?keep so those markets never drop off the list. */
export const openDuelIds = (bets: Bet[]) => [...new Set(bets.filter((b) => b.kind === "duel" && !b.settled).map((b) => b.market))].sort().join(",");

/** Settle due bets from the latest CoinGecko data this screen has loaded. */
export function useAutoSettle(bets: Bet[], duels: Duel[] | null, race: Race | null, now: number, caps: Record<string, number> = {}) {
  useEffect(() => {
    for (const b of bets) {
      if (b.settled || b.expiresAt > now) continue;
      const v = currentValue(b, duels, race, caps);
      if (v != null) settle(b.id, v);
      // the pair left the top-100 neighbour list: settle on its latest CoinGecko ratio instead
      else if (b.kind === "duel" && duels && !pending.has(b.id)) {
        pending.add(b.id);
        getJson<Series>(`/api/board?pair=${b.market}`).then((s) => { if (s.v.length) settle(b.id, s.v[s.v.length - 1]); }).catch(() => pending.delete(b.id));
      }
    }
  }, [now, bets, duels, race, caps]);
}

/**
 * Latest CoinGecko market caps for every coin in an open duel bet, so a position keeps its live value
 * after its pair drops out of the neighbour list. Polls /api/board?live (15s server cache) every 30s.
 */
export function useBetCaps(bets: Bet[]) {
  const ids = [...new Set(bets.filter((b) => b.kind === "duel" && !b.settled).flatMap((b) => b.market.split("--")))].sort().join(",");
  const [caps, setCaps] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!ids) return;
    let on = true;
    const list = ids.split(",");
    const load = () => {
      for (let i = 0; i < list.length; i += 8) {
        getJson<{ caps: Record<string, number> }>(`/api/board?live=${list.slice(i, i + 8).join(",")}`)
          .then((r) => { if (on) setCaps((c) => ({ ...c, ...r.caps })); })
          .catch(() => {});
      }
    };
    load();
    const id = setInterval(load, 30e3);
    return () => { on = false; clearInterval(id); };
  }, [ids]);
  return caps;
}
