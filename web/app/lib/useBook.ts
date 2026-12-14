// One book for the whole app. With a wallet connected, positions live in the shachi program on devnet
// (test USD); without one, the practice book in localStorage (useBets) is used. Same Bet shape either way.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { BN } from "@coral-xyz/anchor";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey, Transaction, type Connection } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { openBet, settleBet, type Bet } from "./board";
import { MINT, SCALE, USD, VAULT, duelLabel, marketId, marketPda, positionPda, program, raceLabel } from "./chain";
import type { Side } from "./pricing";
import { place as placePaper, useBets, type Result } from "./useBets";

const SETTLE_WINDOW = 30 * 60;

export interface PlaceArgs {
  kind: "duel" | "race";
  market: string; // duel id, or race category
  pick: string;
  title: string;
  side: Side;
  lev: number;
  stake: number;
  entry: number;
  days: number;
  raceStart?: number;
}

interface ChainState { owner: string | null; usd: number; sol: number; open: Bet[]; history: Bet[]; result: Result | null; loaded: boolean }
let state: ChainState = { owner: null, usd: 0, sol: 0, open: [], history: [], result: null, loaded: false };
const subs = new Set<() => void>();
const set = (s: Partial<ChainState>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };

// titles and settled positions are kept per wallet in localStorage (a settled position account is closed on-chain)
const metaKey = (owner: string) => `shachi:chain:${owner}`;
interface Meta { titles: Record<string, string>; history: Bet[] }
const readMeta = (owner: string): Meta => { try { return JSON.parse(localStorage.getItem(metaKey(owner)) ?? "") as Meta; } catch { return { titles: {}, history: [] }; } };
const writeMeta = (owner: string, m: Meta) => { try { localStorage.setItem(metaKey(owner), JSON.stringify(m)); } catch {} };

function fromLabel(label: string): Pick<Bet, "kind" | "market" | "pick"> {
  if (label.startsWith("d:")) { const id = label.slice(2); return { kind: "duel", market: id, pick: id.split("--")[0] }; }
  const [, , coin] = label.split(":");
  return { kind: "race", market: "Solana Meme", pick: coin };
}

type Mkt = { label: string; value: BN; points: { ts: BN; value: BN }[] };
/** Same rule as the program: the first value posted at or after expiry, within 30 minutes. */
function settleValue(m: Mkt, expiresAt: number) {
  const pts = m.points.filter((p) => p.value.gtn(0) && p.ts.toNumber() >= expiresAt && p.ts.toNumber() <= expiresAt + SETTLE_WINDOW);
  pts.sort((a, b) => a.ts.toNumber() - b.ts.toNumber());
  return pts[0] ? pts[0].value.toNumber() / SCALE : null;
}

async function refresh(connection: Connection, owner: PublicKey) {
  const key = owner.toBase58();
  const prog = program(connection);
  const ata = getAssociatedTokenAddressSync(MINT, owner);
  const [usd, sol, rows] = await Promise.all([
    connection.getTokenAccountBalance(ata).then((r) => Number(r.value.amount) / USD).catch(() => 0),
    connection.getBalance(owner).then((l) => l / LAMPORTS_PER_SOL).catch(() => 0),
    prog.account.position.all([{ memcmp: { offset: 8, bytes: key } }]),
  ]);
  const prevMk = (state.open as (Bet & { mk?: string })[]).flatMap((b) => (b.mk ? [b.mk] : []));
  const keys = [...new Set([...rows.map((r) => r.account.market.toBase58()), ...prevMk])];
  const mkts = keys.length ? await prog.account.market.fetchMultiple(keys.map((k) => new PublicKey(k))) : [];
  const byKey = new Map(keys.map((k, i) => [k, mkts[i] as Mkt | null]));
  const meta = readMeta(key);

  const open: (Bet & { mk: string })[] = rows.map(({ publicKey, account: a }) => {
    const m = byKey.get(a.market.toBase58());
    const id = publicKey.toBase58();
    const where = m ? fromLabel(m.label) : { kind: "duel" as const, market: "", pick: "" };
    return {
      id, ...where, mk: a.market.toBase58(), onchain: true,
      title: meta.titles[id] ?? m?.label ?? "Position",
      side: a.side === 0 ? "long" : "short", lev: a.lev,
      stake: a.stake.toNumber() / USD, net: a.net.toNumber() / USD, entry: a.entry.toNumber() / SCALE,
      openedAt: a.openedAt.toNumber() * 1000, expiresAt: a.expiresAt.toNumber() * 1000,
      live: m ? m.value.toNumber() / SCALE : undefined,
    };
  });

  // positions that were open last time and are gone now were settled: record them, show the result card
  let result = state.owner === key ? state.result : null;
  if (state.owner === key && state.loaded) {
    for (const b of state.open as (Bet & { mk?: string })[]) {
      if (open.some((o) => o.id === b.id)) continue;
      const m = b.mk ? byKey.get(b.mk) : null;
      const v = m ? settleValue(m, b.expiresAt / 1000) : null;
      const done = v != null ? settleBet(b, v) : { ...b, settled: { at: Date.now(), value: b.entry, payout: b.stake } };
      meta.history = [done, ...meta.history.filter((h) => h.id !== b.id)].slice(0, 50);
      result = { id: b.id, title: b.title, pnl: done.settled!.payout - b.stake };
    }
    writeMeta(key, meta);
  }
  set({ owner: key, usd, sol, open, history: meta.history, result, loaded: true });
}

export function useBook() {
  const paper = useBets();
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const chain = useSyncExternalStore(subscribe, () => state, () => state);

  useEffect(() => {
    if (!publicKey) return;
    let on = true;
    const load = () => refresh(connection, publicKey).catch((e) => console.warn("[shachi] refresh", e));
    if (state.owner !== publicKey.toBase58()) set({ owner: publicKey.toBase58(), usd: 0, sol: 0, open: [], history: [], result: null, loaded: false });
    load();
    const id = setInterval(() => { if (on) load(); }, 15e3);
    return () => { on = false; clearInterval(id); };
  }, [connection, publicKey]);

  const send = useCallback(async (tx: Transaction) => {
    const sig = await sendTransaction(tx, connection);
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
    await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
    if (publicKey) await refresh(connection, publicKey);
    return sig;
  }, [connection, publicKey, sendTransaction]);

  const faucet = useCallback(async () => {
    if (!publicKey) return;
    const ata = getAssociatedTokenAddressSync(MINT, publicKey);
    const ix = await program(connection).methods.faucet().accountsPartial({ user: publicKey, mint: MINT, userToken: ata }).instruction();
    return send(new Transaction().add(createAssociatedTokenAccountIdempotentInstruction(publicKey, ata, publicKey, MINT), ix));
  }, [connection, publicKey, send]);

  const place = useCallback(async (p: PlaceArgs) => {
    if (!publicKey) return void placePaper(openBet(p));
    const label = p.kind === "duel" ? duelLabel(p.market) : raceLabel(p.raceStart!, p.pick);
    const id = await marketId(label);
    const nonce = new BN(Date.now());
    const position = positionPda(publicKey, nonce);
    const roundSecs = Math.max(300, Math.round(p.days * 86400));
    const tx = await program(connection).methods
      .openPosition(nonce, p.side === "long" ? 0 : 1, p.lev, new BN(Math.round(p.stake * USD)), new BN(roundSecs))
      .accountsPartial({ owner: publicKey, market: marketPda(id), position, ownerToken: getAssociatedTokenAddressSync(MINT, publicKey), vault: VAULT })
      .transaction();
    const meta = readMeta(publicKey.toBase58());
    meta.titles[position.toBase58()] = p.title;
    writeMeta(publicKey.toBase58(), meta);
    return send(tx);
  }, [connection, publicKey, send]);

  if (!publicKey) return { mode: "practice" as const, balance: paper.balance, sol: 0, bets: paper.bets, result: paper.result, place, faucet };
  return { mode: "chain" as const, balance: chain.usd, sol: chain.sol, bets: [...chain.open, ...chain.history], result: chain.result, place, faucet, loaded: chain.loaded };
}

export const dismissChainResult = () => set({ result: null });
