"use client";

import { useEffect, useState } from "react";

// Real CoinGecko snapshot (10 Dec 2026): JUP #82 and POL #81 were 0.75% apart and swapped 44 times in 30 days.
const ROWS = [
  { s: "JUP", c: "#3a87fa", cap: 650 },
  { s: "POL", c: "#a78bfa", cap: 655 },
];

/** Two neighbours on the leaderboard trading places, on a loop. */
export function DuelArt() {
  const [flip, setFlip] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setFlip((f) => !f), 2600);
    return () => clearInterval(id);
  }, []);
  // flip = JUP ahead
  const order = flip ? ["JUP", "POL"] : ["POL", "JUP"];
  return (
    <div className="duel-art" aria-label="JUP and POL trading places on the CoinGecko leaderboard">
      <div className="da-head"><span>CoinGecko leaderboard</span><span className="da-live"><i />Live</span></div>
      <div className="da-row dim"><span className="num">#80</span><b>KAS</b><span className="num">$680M</span></div>
      <div className="da-race">
        {ROWS.map((r) => {
          const pos = order.indexOf(r.s);
          const cap = r.s === "JUP" && flip ? 661 : r.cap;
          return (
            <div key={r.s} className={`da-row hot${pos === 0 ? " lead" : ""}`} style={{ transform: `translateY(${pos * 100}%)` }}>
              <span className="num">#{81 + pos}</span>
              <b><i style={{ background: r.c }}>{r.s[0]}</i>{r.s}</b>
              <span className="da-bar"><span style={{ width: `${(cap / 700) * 100}%`, background: r.c }} /></span>
              <span className="num">${cap}M</span>
              {pos === 0 && <span className="da-tag">{r.s === "JUP" ? "Overtook" : "Leads"}</span>}
            </div>
          );
        })}
      </div>
      <div className="da-row dim"><span className="num">#83</span><b>KCS</b><span className="num">$630M</span></div>
      <p className="da-foot">JUP and POL passed each other <b>44×</b> in 30 days.</p>
    </div>
  );
}
