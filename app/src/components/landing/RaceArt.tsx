"use client";

import { useEffect, useRef, useState } from "react";

// Real CoinGecko snapshot: 7 days to 10 Dec 2026, Solana Meme category, market cap growth vs the field average.
const FIELD = [
  { s: "TRUMP", c: "#3a87fa", v: 9.4 },
  { s: "BONK", c: "#34d399", v: 1.9 },
  { s: "WIF", c: "#f472b6", v: -2.5 },
  { s: "PENGU", c: "#f5b94a", v: -8.8 },
];
const at = (v: number) => 12 + ((v + 10) / 20) * 76; // -10%..+10% across the track

/** Four lanes; the runners race to their finish when the card scrolls into view, then replay. */
export function RaceArt() {
  const box = useRef<HTMLDivElement>(null);
  const [go, setGo] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setGo(true); return; }
    let loop: ReturnType<typeof setInterval> | undefined;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || loop) return;
      setGo(true);
      loop = setInterval(() => { setGo(false); setTimeout(() => setGo(true), 500); }, 6000);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); if (loop) clearInterval(loop); };
  }, []);
  return (
    <div ref={box} className={`race-art${go ? " go" : ""}`} aria-label="Solana Meme race: TRUMP led the field">
      <div className="da-head"><span>Solana Meme race</span><span className="dim">7 days to 10 Dec</span></div>
      {FIELD.map((r, i) => (
        <div className="ra-lane" key={r.s}>
          <b>{r.s}</b>
          <span className="ra-track">
            <span className="ra-mid" />
            <i className="ra-runner" style={{ left: go ? `${at(r.v)}%` : "12%", background: r.c, transitionDelay: `${i * 0.08}s` }}>{i === 0 && go && <em>1st</em>}</i>
          </span>
          <span className={`num ${r.v >= 0 ? "up" : "down"}`}>{r.v >= 0 ? "+" : ""}{r.v}%</span>
        </div>
      ))}
      <p className="da-foot">Every coin fell this week. <b>TRUMP</b> still beat the field by 9.4%.</p>
    </div>
  );
}
