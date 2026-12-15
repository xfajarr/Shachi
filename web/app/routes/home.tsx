import { Link } from "react-router";
import { CoinGeckoBadge } from "~/components/Arena";
import { Ticker } from "~/components/Ticker";
import { raceIndex } from "~/lib/board";
import { getDuels, getRace } from "~/lib/board.server";
import { signedPct } from "~/lib/format";
import { TopBar } from "./shell";
import type { Route } from "./+types/home";

export async function loader() {
  // the landing still renders if CoinGecko is slow or down; the live strip just hides
  const [race, duels] = await Promise.all([getRace().catch(() => null), getDuels().catch(() => [])]);
  const idx = race ? raceIndex(race) : [];
  return {
    racers: race ? race.field.map((c, i) => ({ symbol: c.symbol, image: c.image, v: (idx[i] - 1) * 100 })).sort((a, b) => b.v - a.v) : [],
    duel: duels[0] ? { a: duels[0].challenger, b: duels[0].leader, gap: (duels[0].ratio - 1) * 100 } : null,
  };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { racers, duel } = loaderData;
  return (
    <>
      <Ticker />
      <TopBar />
      <main className="page landing">
        <section className="hero-land seig">
          <div>
            <p className="eyebrow">Trade the CoinGecko leaderboard on Solana</p>
            <h1>Bet on who<br />climbs the ranks.</h1>
            <p className="lead">Pick the coin that grows faster. You only risk your stake, and nobody gets liquidated mid-round.</p>
            <div className="row">
              <Link className="btn dive press" to="/races">Join the race</Link>
              <Link className="btn ghost press" to="/duels">Pick a duel</Link>
            </div>
          </div>
          <img className="hero-orca" src="/shachi-orca.png" alt="" />
          <svg className="hero-wave" viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30 Q50 6 100 30 T200 30 T300 30 T400 30 T500 30 T600 30 T700 30 T800 30 V60 H0Z" /></svg>
        </section>

        <section className="land-grid">
          <Link to="/races" className="card land-card">
            <h2>Races</h2>
            <p className="muted">Four Solana memes, one week. Back the fastest grower, or the one that sinks.</p>
            <div className="mini-race">
              {racers.map((r, k) => (
                <div key={r.symbol} className="mini-row">
                  <span className={`rank ${k === 0 ? "first" : ""}`}>{k + 1}</span>
                  <img src={r.image} alt="" />
                  <b>{r.symbol}</b>
                  <span className={r.v >= 0 ? "up" : "down"}>{signedPct(r.v, 1)}</span>
                </div>
              ))}
            </div>
          </Link>
          <Link to="/duels" className="card land-card">
            <h2>Duels</h2>
            <p className="muted">Two neighbours on the CoinGecko top 100. Will the smaller one pass the bigger one?</p>
            {duel && (
              <div className="mini-duel">
                <span><img src={duel.a.image} alt="" /><b>{duel.a.symbol}</b></span>
                <span className="gap">{Math.abs(duel.gap).toFixed(2)}% {duel.gap < 0 ? "to go" : "ahead"}</span>
                <span><b>{duel.b.symbol}</b><img src={duel.b.image} alt="" /></span>
              </div>
            )}
          </Link>
        </section>

        <section className="card steps">
          <div><b>1. Pick</b><p className="muted">A swimmer in the race, or a side in a duel.</p></div>
          <div><b>2. Splash</b><p className="muted">Choose 2x to 10x. Your stake is the most you can lose.</p></div>
          <div><b>3. Breach</b><p className="muted">When the round ends, CoinGecko market caps settle it. Your max win is shown before you dive in.</p></div>
        </section>

        <footer className="land-foot"><CoinGeckoBadge /></footer>
      </main>
    </>
  );
}
