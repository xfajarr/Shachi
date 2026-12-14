import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { usd, signedUsd } from "~/lib/format";
import { dismissChainResult, useBook } from "~/lib/useBook";
import { dismissResult } from "~/lib/useBets";

export function TopBar() {
  const { balance, mode } = useBook();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const nav = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  // the white pill swims to whichever tab is active
  useLayoutEffect(() => {
    const place = () => {
      const a = nav.current?.querySelector<HTMLAnchorElement>("a.active");
      setPill(a ? { left: a.offsetLeft, width: a.offsetWidth } : null);
    };
    place();
    document.fonts?.ready.then(place);
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [pathname]);
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="Shachi home">
        <img src="/shachi-orca.png" alt="" width={58} height={45} />
        <b>Shachi</b>
        <span className="kana">シャチ</span>
      </Link>
      <nav className={`nav ${pill ? "has-pill" : ""}`} ref={nav}>
        {pill && <span className="nav-pill" style={{ left: pill.left, width: pill.width }} aria-hidden="true" />}
        {pill && <span key={pathname} className="nav-splash" style={{ left: pill.left }} aria-hidden="true" />}
        <NavLink to="/races">Races</NavLink>
        <NavLink to="/duels">Duels</NavLink>
        <NavLink to="/portfolio">My pod</NavLink>
      </nav>
      <div className="wallet-box">
        <span className="balance" title={mode === "chain" ? "Test USD on Solana devnet" : "Practice balance (no wallet)"}>
          {usd(balance)}<small>{mode === "chain" ? "test USD" : "practice"}</small>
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
      <span className="result-orca"><img src="/shachi-orca.png" alt="" className={win ? "" : "sink"} /></span>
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
      <TopBar />
      <Outlet />
      <ResultCard />
    </>
  );
}
