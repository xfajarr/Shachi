// Devnet end-to-end check: faucet -> open a 5-minute position -> wait for the keeper to settle it.
// node scripts/e2e.mjs <trader keypair path> [duel id]
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import anchor from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const [path] = process.argv.slice(2);
const idl = JSON.parse(readFileSync(new URL("../app/lib/idl/shachi.json", import.meta.url)));
const me = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const connection = new Connection(process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com", "confirmed");
const prog = new Program(idl, new AnchorProvider(connection, new Wallet(me), { commitment: "confirmed" }));
const pda = (...s) => PublicKey.findProgramAddressSync(s, prog.programId)[0];
const mint = pda(Buffer.from("mint")), vault = pda(Buffer.from("vault"));
const ata = getAssociatedTokenAddressSync(mint, me.publicKey);
const usd = async () => Number((await connection.getTokenAccountBalance(ata)).value.amount) / 1e6;

const faucet = await prog.methods.faucet().accountsPartial({ user: me.publicKey, mint, userToken: ata }).instruction();
await prog.provider.sendAndConfirm(new Transaction().add(createAssociatedTokenAccountIdempotentInstruction(me.publicKey, ata, me.publicKey, mint), faucet));
console.log("faucet ->", await usd(), "test USD");

const markets = (await prog.account.market.all()).filter((m) => m.account.label.startsWith("d:"));
const fresh = markets.sort((a, b) => b.account.updatedAt.toNumber() - a.account.updatedAt.toNumber())[0];
const label = process.argv[3] ? `d:${process.argv[3]}` : fresh.account.label;
const id = createHash("sha256").update(label).digest();
const nonce = new BN(Date.now());
const position = pda(Buffer.from("position"), me.publicKey.toBuffer(), nonce.toArrayLike(Buffer, "le", 8));
await prog.methods.openPosition(nonce, 0, 5, new BN(100e6), new BN(300))
  .accountsPartial({ owner: me.publicKey, market: pda(Buffer.from("market"), id), position, ownerToken: ata, vault }).rpc();
const p = await prog.account.position.fetch(position);
console.log("opened", position.toBase58(), "on", label, "entry", p.entry.toNumber() / 1e9, "balance", await usd());
console.log("waiting for the keeper to settle (round ends", new Date(p.expiresAt.toNumber() * 1000).toISOString().slice(11, 19), "UTC)…");
for (let i = 0; i < 30; i++) {
  await new Promise((r) => setTimeout(r, 30e3));
  if (!(await connection.getAccountInfo(position))) { console.log("settled by the keeper; balance", await usd(), "test USD"); process.exit(0); }
}
console.log("not settled after 15 minutes"); process.exit(1);
