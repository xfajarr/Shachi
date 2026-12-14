// Shared between the browser, the server and the keeper: program id, PDAs and how a market is named on-chain.
import { AnchorProvider, BN, Program, type Wallet } from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import idl from "./idl/shachi.json";
import type { Shachi } from "./idl/shachi";

export const PROGRAM_ID = new PublicKey(idl.address);
export const RPC = (typeof process !== "undefined" && process.env?.SOLANA_RPC_URL) || "https://api.devnet.solana.com";
export const USD = 1_000_000; // test USD has 6 decimals
export const SCALE = 1e9; // market values on-chain are fixed point

const pda = (...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
export const CONFIG = pda(Buffer.from("config"));
export const MINT = pda(Buffer.from("mint"));
export const VAULT = pda(Buffer.from("vault"));
export const marketPda = (id: Uint8Array) => pda(Buffer.from("market"), id);
export const positionPda = (owner: PublicKey, nonce: BN) => pda(Buffer.from("position"), owner.toBuffer(), nonce.toArrayLike(Buffer, "le", 8));

/** On-chain market label (max 64 bytes): `d:<challenger>--<leader>` for a duel, `r:<race start>:<coin>` for a race coin. */
export const duelLabel = (duelId: string) => `d:${duelId}`.slice(0, 64);
export const raceLabel = (raceStart: number, coinId: string) => `r:${new Date(raceStart).toISOString().slice(0, 10)}:${coinId}`.slice(0, 64);

export async function sha256(data: string | Uint8Array) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}
export const marketId = (label: string) => sha256(label);

export function program(connection: Connection, wallet?: Wallet) {
  const provider = new AnchorProvider(connection, wallet ?? ({ publicKey: PublicKey.default } as Wallet), { commitment: "confirmed" });
  return new Program<Shachi>(idl as Shachi, provider);
}
