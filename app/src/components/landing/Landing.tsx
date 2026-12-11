"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DotGlow } from "@/components/DotGlow";
import { TokenLogo } from "@/components/TokenLogo";
import { useMarket } from "@/state/market";
import { pct } from "@/lib/format";
import { Rise, useLandingMotion } from "./motion";
import { StatGrid } from "./StatGrid";
import { Steps } from "./Steps";
import { TerminalPeek } from "./TerminalPeek";
import { DuelArt } from "./DuelArt";
import { CoinGeckoBadge } from "../CoinGeckoBadge";
import { RaceArt } from "./RaceArt";

// the duel in three beats, read top to bottom next to the mini leaderboard
const BEATS = [
  { t: "Two neighbours", d: "JUP sits at #82 on CoinGecko, POL at #81. Their market caps are less than 1% apart." },
  { t: "You make the call", d: "Back JUP to overtake, or POL to hold. Your stake is the most you can lose." },
  { t: "CoinGecko settles", d: "When the round ends, CoinGecko market caps decide. The further it moves your way, the more you earn, up to a cap." },
];

/** One slow row of coin pills. Pauses under the pointer. */
function Tape() {
  const { coins } = useMarket();
  if (!coins.length) return <div className="lp-tape" />;
  const row = (dup: boolean) =>
    coins.map((c) => (
      <span className="lp-coin" key={(dup ? "b" : "a") + c.id} aria-hidden={dup || undefined}>
        <TokenLogo src={c.image} size={24} alt={dup ? "" : c.name} />
        <b>{c.symbol.toUpperCase()}</b>
        <span className="num">${c.price >= 1 ? c.price.toLocaleString("en-US", { maximumFractionDigits: 2 }) : c.price.toPrecision(3)}</span>
        <span className={`num chg ${c.change24h < 0 ? "down" : "up"}`}>{pct(c.change24h, 2)}</span>
      </span>
    ));
  return (
    <div className="lp-tape" aria-label="Market prices">
      <div className="lp-tape-track">{row(false)}{row(true)}</div>
    </div>
  );
}

/** Full-width bar at the top of the page; once you scroll it gathers into one floating frame. */
function Nav() {
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    const on = () => setFramed(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`lp-nav${framed ? " framed" : ""}`}>
      <div className="lp-nav-in">
        <Link href="/" className="lp-brand">shachi</Link>
        <nav className="lp-links" aria-label="Sections">
          <a href="#how">How it works</a>
          <Link href="/duels">Duels</Link>
          <Link href="/races">Races</Link>
        </nav>
        <Link href="/duels" className="lp-btn ghost sm">Launch app</Link>
      </div>
    </header>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="lp-how lp-wrap">
      <div className="lp-how-art" data-parallax="0.07">
        <div data-reveal><DuelArt /></div>
      </div>
      <div className="lp-how-copy" data-parallax="-0.04">
        <span className="lp-pill" data-reveal>How a duel works</span>
        <Rise lines={["Two coins.", "One leaderboard."]} />
        <ol className="lp-beats" data-reveal>
          {BEATS.map((b, i) => (
            <li key={b.t} className="on">
              <span className="n num">{i + 1}</span>
              <div><b>{b.t}</b><p>{b.d}</p></div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Landing() {
  useLandingMotion();
  const hero = useRef<HTMLElement>(null);

  // pointer parallax for the hero chart: --hx / --hy run from -1 to 1 across the section
  useEffect(() => {
    const el = hero.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--hx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
      el.style.setProperty("--hy", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
    };
    el.addEventListener("pointermove", move);
    return () => el.removeEventListener("pointermove", move);
  }, []);

  return (
    <div className="landing" id="top">
      <Nav />

      {/* hero */}
      <section className="lp-hero" ref={hero}>
        <div className="lp-beam" aria-hidden="true" />
        <div className="lp-hero-dots" aria-hidden="true"><DotGlow origin={[0.5, 0.05]} reach={0.42} strength={0.75} /></div>
        <div className="lp-wrap lp-hero-in">
          <span className="lp-eyebrow lp-rise" style={{ animationDelay: "0.05s" }}><i />Trade the CoinGecko leaderboard on Solana</span>
          <Rise as="h1" className="lp-h1" delay={150} step={90} lines={["Bet on who", { t: "climbs the ranks.", c: "accent" }]} />
          <p className="lp-sub lp-rise" style={{ animationDelay: "0.55s" }}>
            Pick which coin overtakes the other on the CoinGecko leaderboard. You only risk your stake.
          </p>
          <div className="lp-ctas lp-rise" style={{ animationDelay: "0.68s" }}>
            <Link href="/duels" className="lp-btn primary">Start a duel</Link>
            <Link href="/races" className="lp-btn ghost">Join the race</Link>
          </div>
        </div>
      </section>

      {/* the live terminal: peeks under the hero, grows to full frame on scroll */}
      <TerminalPeek />

      {/* stats on a brick-wall grid */}
      <section id="stats" className="lp-stats lp-wrap">
        <div className="lp-head center" data-parallax="0.06">
          <Rise lines={["One leaderboard", "decides your trade:", { t: "CoinGecko's.", c: "dim" }]} />
          <p data-reveal>Market caps move every day, and neighbours on the leaderboard trade places all the time. Every position is fully collateralized, so nothing can close it before your round ends.</p>
        </div>
        <div data-reveal>
          <StatGrid />
        </div>
      </section>

      <HowItWorks />

      {/* steps: pinned, advances with scroll */}
      <section id="steps" className="lp-steps">
        <Steps>
          <div className="lp-head center">
            <Rise lines={["Three steps.", "That's the whole game."]} />
            <p data-reveal>Pick a market, make your call, and let CoinGecko settle it. Keep scrolling.</p>
          </div>
        </Steps>
      </section>

      {/* races */}
      <section id="races" className="lp-fade lp-wrap">
        <div className="lp-fade-copy" data-parallax="-0.04">
          <span className="lp-pill" data-reveal>Races</span>
          <Rise lines={["Four coins.", "One week. One winner."]} />
          <p data-reveal>The top four coins of a CoinGecko category race for a week. Back the one that grows most. A red week still has a winner.</p>
          <ul className="lp-checks" data-reveal>
            <li>The field comes straight from CoinGecko&apos;s category rankings</li>
            <li>Settled on market caps at Monday 00:00 UTC</li>
            <li>Your stake is the most you can lose</li>
          </ul>
          <Link href="/races" className="lp-btn line" data-reveal>Open Races →</Link>
        </div>
        <div className="lp-fade-art" data-parallax="0.08">
          <div data-reveal><RaceArt /></div>
        </div>
      </section>

      {/* live prices */}
      <section className="lp-tape-wrap">
        <Tape />
      </section>

      {/* footer: giant faint wordmark, one rounded card sitting over its lower half */}
      <footer className="lp-foot">
        <div className="lp-foot-word" aria-hidden="true">
          <span data-parallax="0.1" data-parallax-always>shachi</span>
        </div>
        <div className="lp-foot-card">
          <div className="lp-foot-top">
            <div className="lp-foot-lead">
              <Link href="/" className="lp-brand">shachi</Link>
              <h2>Trade the leaderboard.</h2>
              <p>Duels and races on the CoinGecko leaderboard, settled on Solana. No liquidation before your round ends: the most you can lose is your stake, and profit is capped at ~3x.</p>
              <CoinGeckoBadge className="lp-cg" />
              <div className="lp-foot-cta">
                <Link href="/duels" className="lp-btn primary">Start a duel</Link>
                <Link href="/races" className="lp-btn ghost">Join the race</Link>
                <span className="lp-status"><i />Live on devnet</span>
              </div>
            </div>
            <nav className="lp-foot-cols" aria-label="Footer">
              <div>
                <h4>Trade</h4>
                <Link href="/duels">Duels</Link>
                <Link href="/races">Races</Link>
              </div>
              <div>
                <h4>Learn</h4>
                <a href="#how">How it works</a>
                <a href="#steps">Three steps</a>
                <a href="#races">How races work</a>
              </div>
            </nav>
          </div>
          <div className="lp-foot-bar">
            <span className="legal">
              <span className="num">© 2026 Shachi</span>
              <span>Devnet beta with paper balances. Nothing here is financial advice.</span>
            </span>
            <a href="#top">Back to top ↑</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
