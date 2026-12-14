import "./env.server";
import { readFileSync } from "node:fs";
import { BN, Wallet } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { raceIndex } from "./board";
import { getDuels, getRace } from "./board.server";
import { MINT, RPC, SCALE, duelLabel, marketId, marketPda, program, raceLabel, sha256 } from "./chain";

// The keeper, inside the web server process: every minute it posts each listed market's CoinGecko value on-chain
// (with a hash of the CoinGecko numbers it came from) and settles positions whose round has ended.
// Runs only when KEEPER_SECRET (a JSON secret-key array) or KEEPER_KEYPAIR (a keypair file path) is set.
const EVERY = 60e3;
const PER_TX = 5;

function keeperKey(): Keypair | null {
  try {
    const raw = process.env.KEEPER_SECRET ?? (process.env.KEEPER_KEYPAIR ? readFileSync(process.env.KEEPER_KEYPAIR, "utf8") : null);
    return raw ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw))) : null;
  } catch (e) {
    console.error("[keeper] bad keypair:", e);
    return null;
  }
}

const g = globalThis as { __shachiKeeper?: boolean }; // one keeper per process, even across dev reloads
export function startKeeper() {
  if (g.__shachiKeeper) return;
  g.__shachiKeeper = true;
  const key = keeperKey();
  if (!key) return console.log("[keeper] off (no KEEPER_SECRET / KEEPER_KEYPAIR)");
  const connection = new Connection(RPC, "confirmed");
  const prog = program(connection, new Wallet(key));
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try { await tick(connection, prog, key); } catch (e) { console.error("[keeper]", e instanceof Error ? e.message : e); }
    busy = false;
  };
  console.log("[keeper] on as", key.publicKey.toBase58());
  run();
  setInterval(run, EVERY);
}

type Prog = ReturnType<typeof program>;

async function send(connection: Connection, key: Keypair, ixs: TransactionInstruction[]) {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = key.publicKey;
  tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  tx.sign(key);
  return connection.sendRawTransaction(tx.serialize());
}

async function tick(connection: Connection, prog: Prog, key: Keypair) {
  const now = Date.now() / 1000;
  const positions = await prog.account.position.all();
  const marketKeys = [...new Set(positions.map((p) => p.account.market.toBase58()))].map((k) => new PublicKey(k));
  const markets = marketKeys.length ? await prog.account.market.fetchMultiple(marketKeys) : [];
  // duels with an open position stay posted even after they stop being neighbours
  const keep = markets.flatMap((m) => (m?.label.startsWith("d:") ? [m.label.slice(2)] : []));

  const [duels, race] = await Promise.all([getDuels(keep), getRace()]);
  const posts: { label: string; value: number; source: unknown }[] = duels.map((d) => ({
    label: duelLabel(d.id), value: d.ratio, source: { duel: d.id, challenger: d.challenger.marketCap, leader: d.leader.marketCap },
  }));
  const idx = raceIndex(race);
  race.field.forEach((c, i) => posts.push({
    label: raceLabel(race.start, c.id), value: idx[i], source: { race: race.start, coin: c.id, t: race.t[race.t.length - 1], growth: race.lines.map((l) => l[l.length - 1]) },
  }));

  const ixs: TransactionInstruction[] = [];
  for (const p of posts) {
    if (!(p.value > 0)) continue;
    const id = await marketId(p.label);
    const hash = await sha256(JSON.stringify(p.source));
    ixs.push(await prog.methods.postValue([...id], p.label, new BN(Math.round(p.value * SCALE)), [...hash])
      .accountsPartial({ keeper: key.publicKey, market: marketPda(id) }).instruction());
  }
  for (let i = 0; i < ixs.length; i += PER_TX) await send(connection, key, ixs.slice(i, i + PER_TX)).catch((e) => console.error("[keeper] post:", e.message));

  // settle every position whose round has ended; the program refuses if the settle value isn't posted yet
  for (const p of positions) {
    if (p.account.expiresAt.toNumber() > now) continue;
    const owner = p.account.owner;
    const ix = await prog.methods.settlePosition().accountsPartial({
      settler: key.publicKey, market: p.account.market, position: p.publicKey, owner, ownerToken: getAssociatedTokenAddressSync(MINT, owner),
    }).instruction();
    await send(connection, key, [ix]).then((sig) => console.log("[keeper] settled", p.publicKey.toBase58(), sig)).catch(() => {});
  }
}
