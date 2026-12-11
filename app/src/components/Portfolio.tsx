"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { currentValue, getJson, type Bet, type Duel, type Race } from "@/lib/board";
import { payoutAt } from "@/lib/pricing";
import { countdown, signedUsd, usd } from "@/lib/format";
import { openDuelIds, useAutoSettle, useBetCaps, useBets } from "@/lib/useBets";
import { CoinGeckoBadge } from "./CoinGeckoBadge";

const gapPct = (x: number) => `${x >= 1 ? "+" : ""}${((x - 1) * 100).toFixed(2)}%`;
const when = (t: number) => new Date(t).toUTCString().slice(5, 22) + " UTC";
const money = (x: number) => (Math.abs(x) < 0.005 ? "$0.00" : signedUsd(x));
const tone = (x: number) => (Math.abs(x) < 0.005 ? "" : x > 0 ? "up" : "down");

/** "KAS overtakes", "ARB holds", or "Back TRUMP". */
function call(b: Bet) {
  if (b.kind === "race") return `Back ${b.title.split(/ in the | · /)[0]}`;
  const [a, l] = b.title.split(" vs ");
  return b.side === "long" ? `${a} overtakes` : `${l} holds`;
}

export function Portfolio() {
  const { balance, bets, settle, reset } = useBets();
  const [duels, setDuels] = useState<Duel[] | null>(null);
  const [race, setRace] = useState<Race | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const keep = openDuelIds(bets);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const load = () => {
      getJson<{ duels: Duel[] }>(`/api/board${keep ? `?keep=${keep}` : ""}`).then((r) => setDuels(r.duels)).catch(() => {});
      getJson<Race>("/api/board?kind=race").then(setRace).catch(() => {});
    };
    load();
    const refresh = setInterval(load, 120e3);
    return () => { clearInterval(tick); clearInterval(refresh); };
  }, [keep]);
  const caps = useBetCaps(bets);
  useAutoSettle(bets, settle, duels, race, now, caps);

  const open = bets.filter((b) => !b.settled);
  const done = bets.filter((b) => b.settled);
  const valueOf = (b: Bet) => {
    const v = currentValue(b, duels, race, caps);
    return v == null ? null : payoutAt(b.side, b.q, b.floor, b.cap, v);
  };
  const inPlay = open.reduce((a, b) => a + b.stake, 0);
  const unreal = open.reduce((a, b) => a + ((valueOf(b) ?? b.stake) - b.stake), 0);
  const realized = done.reduce((a, b) => a + b.settled!.payout - b.stake, 0);
  const wins = done.filter((b) => b.settled!.payout > b.stake).length;

  const stats = [
    { k: "Balance", v: usd(balance), sub: "Paper USDC" },
    { k: "In play", v: usd(inPlay), sub: `${open.length} open` },
    { k: "Open P&L", v: money(unreal), tone: unreal, sub: "If settled now" },
    { k: "Settled P&L", v: money(realized), tone: realized, sub: `${done.length} settled` },
    { k: "Win rate", v: done.length ? `${Math.round((wins / done.length) * 100)}%` : "–", sub: `${wins} of ${done.length}` },
  ];

  return (
    <div className="page pf">
      <div className="pf-head">
        <h1>Portfolio</h1>
        {bets.length > 0 && <button type="button" className="btn" onClick={() => { if (window.confirm("Reset to $1,000 and clear every position?")) reset(); }}>Reset paper balance</button>}
      </div>

      <div className="pf-stats">
        {stats.map((s) => (
          <div className="frame pf-stat" key={s.k}>
            <span>{s.k}</span>
            <b className={`num ${s.tone === undefined ? "" : tone(s.tone)}`}>{s.v}</b>
            <small>{s.sub}</small>
          </div>
        ))}
      </div>

      {bets.length === 0 ? (
        <div className="frame empty pf-empty">
          <b>No positions yet</b>
          <span>Pick a duel or back a coin in this week&apos;s race.</span>
          <div className="pf-ctas"><Link href="/duels" className="btn acc">Start a duel</Link><Link href="/races" className="btn">Join the race</Link></div>
        </div>
      ) : (
        <>
          <div className="frame">
            <div className="fh"><h2>Open positions</h2><span className="muted num" style={{ fontSize: 13 }}>{open.length}</span></div>
            {open.length === 0 ? <div className="empty"><b>Nothing open</b></div> : (
              <div className="tbl-wrap">
                <table>
                  <thead><tr><th>Market</th><th>Your call</th><th className="r">Stake</th><th className="r">Entry</th><th className="r">Now</th><th className="r">P&amp;L</th><th className="r">Settles in</th></tr></thead>
                  <tbody>
                    {open.map((b) => {
                      const v = currentValue(b, duels, race, caps);
                      const pay = valueOf(b);
                      return (
                        <tr key={b.id}>
                          <td><Link href={b.kind === "duel" ? "/duels" : "/races"} className="pf-mk"><span className={`chip ${b.kind === "duel" ? "acc" : "mut"}`}>{b.kind === "duel" ? "Duel" : "Race"}</span><b>{b.title}</b></Link></td>
                          <td>{call(b)} <span className="muted">{b.lev}x</span></td>
                          <td className="r num">{usd(b.stake)}</td>
                          <td className="r num">{gapPct(b.entry)}</td>
                          <td className="r num">{v == null ? "…" : gapPct(v)}</td>
                          <td className={`r num ${pay == null ? "" : tone(pay - b.stake)}`}>{pay == null ? "…" : money(pay - b.stake)}</td>
                          <td className="r num">{countdown(b.expiresAt - now)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="frame">
            <div className="fh"><h2>History</h2><span className="muted num" style={{ fontSize: 13 }}>{done.length}</span></div>
            {done.length === 0 ? <div className="empty"><b>No settled positions yet</b></div> : (
              <div className="tbl-wrap">
                <table>
                  <thead><tr><th>Market</th><th>Your call</th><th className="r">Stake</th><th className="r">Entry</th><th className="r">Final</th><th className="r">Paid</th><th className="r">P&amp;L</th><th className="r">Settled</th></tr></thead>
                  <tbody>
                    {done.map((b) => {
                      const s = b.settled!;
                      return (
                        <tr key={b.id}>
                          <td><span className="pf-mk"><span className={`chip ${b.kind === "duel" ? "acc" : "mut"}`}>{b.kind === "duel" ? "Duel" : "Race"}</span><b>{b.title}</b></span></td>
                          <td>{call(b)} <span className="muted">{b.lev}x</span></td>
                          <td className="r num">{usd(b.stake)}</td>
                          <td className="r num">{gapPct(b.entry)}</td>
                          <td className="r num">{gapPct(s.value)}</td>
                          <td className="r num">{usd(s.payout)}</td>
                          <td className={`r num ${tone(s.payout - b.stake)}`}>{money(s.payout - b.stake)}</td>
                          <td className="r num muted">{when(s.at)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      <div className="pf-note"><CoinGeckoBadge /></div>
    </div>
  );
}
