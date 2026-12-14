// One-time devnet setup: initialize config/mint/vault with the keeper, then seed the vault with test USD.
// node scripts/setup.mjs <admin keypair path> <keeper pubkey> [vault test USD]
import { readFileSync } from "node:fs";
import anchor from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const [adminPath, keeper, seed = "1000000"] = process.argv.slice(2);
const idl = JSON.parse(readFileSync(new URL("../app/lib/idl/shachi.json", import.meta.url)));
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(adminPath, "utf8"))));
const connection = new Connection(process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com", "confirmed");
const program = new Program(idl, new AnchorProvider(connection, new Wallet(admin), { commitment: "confirmed" }));
const pda = (s) => PublicKey.findProgramAddressSync([Buffer.from(s)], program.programId)[0];

const config = pda("config");
if (!(await connection.getAccountInfo(config))) {
  const sig = await program.methods.initialize(new PublicKey(keeper)).accounts({ admin: admin.publicKey }).rpc();
  console.log("initialized", sig);
} else console.log("config exists");
const sig = await program.methods.seedVault(new BN(seed).mul(new BN(1_000_000))).accounts({ admin: admin.publicKey, mint: pda("mint"), vault: pda("vault") }).rpc();
console.log("seeded vault with", seed, "test USD", sig);
console.log({ program: program.programId.toBase58(), config: config.toBase58(), mint: pda("mint").toBase58(), vault: pda("vault").toBase58() });
