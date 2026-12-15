import { useEffect, useState } from "react";
import { Link, Outlet } from "react-router";
import { BaseWalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { OrcaNav } from "~/components/OrcaNav";
import { ORCA, Pixel } from "~/components/Pixel";
import { usd, signedUsd } from "~/lib/format";
import { dismissChainResult, useBook } from "~/lib/useBook";
import { dismissResult } from "~/lib/useBets";

const walletLabels = {
  "no-wallet": "Connect",
  "has-wallet": "Connect",
  connecting: "Connecting...",
  "change-wallet": "Change wallet",
  "copy-address": "Copy address",
  copied: "Copied",
  disconnect: "Disconnect",
};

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
      <OrcaNav />
      <div className="wallet-box">
        {mode === "chain" && (
          <span className="balance" title="Test USD on Solana devnet">
            <small>Test USD</small>
            {usd(balance)}
          </span>
        )}
        {mounted && <BaseWalletMultiButton labels={walletLabels} />}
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
      <TopBar />
      <Outlet />
      <ResultCard />
    </>
  );
}
