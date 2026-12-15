import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router";
import { ORCA, Pixel } from "~/components/Pixel";
import { Ticker } from "~/components/Ticker";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { usd, signedUsd } from "~/lib/format";
import { dismissChainResult, useBook } from "~/lib/useBook";
import { dismissResult } from "~/lib/useBets";

export function TopBar() {
  const { balance, mode } = useBook();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="Shachi home">
        <span className="brand-mark"><Pixel art={ORCA} size={2} /></span>
        <b>Shachi</b>
      </Link>
      <nav className="nav" aria-label="Main">
        <NavLink to="/races">Races</NavLink>
        <NavLink to="/duels">Duels</NavLink>
        <NavLink to="/portfolio">My pod</NavLink>
      </nav>
      <div className="wallet-box">
        <span className="balance" title={mode === "chain" ? "Test USD on Solana devnet" : "Practice balance (no wallet)"}>
          <small>{mode === "chain" ? "Test USD" : "Practice"}</small>
          {usd(balance)}
        </span>
        {mounted && <WalletMultiButton />}
      </div>
    </header>
  );
}

/** Win: the orca breaches. Loss: it dives. Shown when a position settles. */
function ResultCard() {
  const { result, mode } = useBook();
  const dismiss = mode === "chain" ? dismissChainResult : dismissResult;
  useEffect(() => {
    if (!result) return;
    const id = setTimeout(dismiss, 7000);
    return () => clearTimeout(id);
  }, [result]);
  if (!result) return null;
  const win = result.pnl >= 0;
  return (
    <button type="button" className={`result ${win ? "win" : "loss"}`} onClick={dismiss} aria-live="polite">
      <span className="result-orca"><Pixel art={ORCA} size={4} className={win ? "" : "sink"} /></span>
      <span className="result-text">
        <b>{win ? "Breach!" : "Dived."} {signedUsd(result.pnl)}</b>
        <small>{result.title}</small>
      </span>
      {win && <span className="stamp" aria-hidden="true">勝</span>}
    </button>
  );
}

export default function Shell() {
  return (
    <>
      <Ticker />
      <TopBar />
      <Outlet />
      <ResultCard />
    </>
  );
}
