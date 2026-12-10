"use client";

// ponytail: paper bets in localStorage until the CoinGecko oracle market ships on-chain; same Bet shape then.
import { useCallback, useEffect, useState } from "react";
import { settleBet, type Bet } from "./board";

const KEY = "shachi:bets:v1";
const START = 1000;

interface Book { balance: number; bets: Bet[] }

function load(): Book {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Book | null;
    if (v && Array.isArray(v.bets) && typeof v.balance === "number") return v;
  } catch {}
  return { balance: START, bets: [] };
}

export function useBets() {
  const [book, setBook] = useState<Book>({ balance: START, bets: [] });
  useEffect(() => setBook(load()), []);
  const save = useCallback((f: (b: Book) => Book) => {
    setBook((prev) => {
      const next = f(prev);
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);
  const place = useCallback((bet: Bet) => save((b) => ({ balance: b.balance - bet.stake, bets: [bet, ...b.bets] })), [save]);
  const settle = useCallback((id: string, value: number) => save((b) => {
    const bet = b.bets.find((x) => x.id === id);
    if (!bet || bet.settled) return b;
    const done = settleBet(bet, value);
    return { balance: b.balance + done.settled!.payout, bets: b.bets.map((x) => (x.id === id ? done : x)) };
  }), [save]);
  const reset = useCallback(() => save(() => ({ balance: START, bets: [] })), [save]);
  return { ...book, place, settle, reset };
}
