import { useEffect, useState } from "react";
import { Link } from "react-router";
import { CoinGeckoBadge, Positions, useNow } from "~/components/Arena";
import { getJson, type Duel, type Race } from "~/lib/board";
import { betPayout, currentValue } from "~/lib/board";
import { signedUsd, usd } from "~/lib/format";
import { openDuelIds, reset, useAutoSettle, useBetCaps, useBets } from "~/lib/useBets";
import { useBook } from "~/lib/useBook";
import type { Route } from "./+types/portfolio";

export const meta: Route.MetaFunction = () => [{ title: "My pod | Shachi" }];

export default function Portfolio() {
  const { balance, bets, mode } = useBook();
  const paper = useBets();
  const now = useNow();
  const [duels, setDuels] = useState<Duel[] | null>(null);
  const [race, setRace] = useState<Race | null>(null);
  const keep = openDuelIds(bets);
  useEffect(() => {
    getJson<{ duels: Duel[] }>(`/api/board${keep ? `?keep=${keep}` : ""}`).then((r) => setDuels(r.duels)).catch(() => {});
    getJson<Race>("/api/board?kind=race").then(setRace).catch(() => {});
  }, [keep]);
  const caps = useBetCaps(paper.bets);
  useAutoSettle(paper.bets, duels, race, now, caps);

  const open = bets.filter((b) => !b.settled);
  const done = bets.filter((b) => b.settled);
  const openPnl = open.reduce((a, b) => {
    const cur = currentValue(b, duels, race, caps);
    return cur == null ? a : a + betPayout(b, cur) - b.stake;
  }, 0);
  const settledPnl = done.reduce((a, b) => a + b.settled!.payout - b.stake, 0);
  const wins = done.filter((b) => b.settled!.payout >= b.stake).length;
  const tone = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "");

  return (
    <main className="page portfolio">
      <div className="stats">
        <div className="card stat"><span>Balance</span><b>{usd(balance)}</b><small>{mode === "chain" ? "Test USD on devnet" : "Practice mode"}</small></div>
        <div className="card stat"><span>In play</span><b>{usd(open.reduce((a, b) => a + b.stake, 0))}</b><small>{open.length} open</small></div>
        <div className="card stat"><span>Open P&amp;L</span><b className={tone(openPnl)}>{signedUsd(openPnl)}</b></div>
        <div className="card stat"><span>Settled P&amp;L</span><b className={tone(settledPnl)}>{signedUsd(settledPnl)}</b></div>
        <div className="card stat"><span>Win rate</span><b>{done.length ? `${Math.round((wins / done.length) * 100)}%` : "–"}</b><small>{done.length} settled</small></div>
      </div>
      {bets.length === 0 && (
        <section className="card empty-pod">
          <img src="/shachi-orca.png" alt="" />
          <p>Your pod is empty.</p>
          <div className="row"><Link className="btn" to="/races">Join a race</Link><Link className="btn ghost" to="/duels">Pick a duel</Link></div>
        </section>
      )}
      {bets.length > 0 && <Positions duels={duels} race={race} caps={caps} now={now} />}
      <div className="pod-foot">
        <CoinGeckoBadge />
        {mode === "practice" && bets.length > 0 && <button type="button" className="link" onClick={() => { if (window.confirm("Reset your practice balance and bets?")) reset(); }}>Reset practice balance</button>}
      </div>
    </main>
  );
}
