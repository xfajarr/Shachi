import type { Route } from "./+types/api.rpc";

// Browser JSON-RPC goes through the server, so the devnet RPC key (SOLANA_RPC_URL) stays here and the public
// endpoint's rate limits don't hit players. Only the methods the app uses are forwarded.
const ALLOWED = new Set([
  "getAccountInfo", "getMultipleAccounts", "getProgramAccounts", "getBalance", "getTokenAccountBalance",
  "getLatestBlockhash", "getBlockHeight", "getSignatureStatuses", "sendTransaction", "simulateTransaction",
  "getFeeForMessage", "getMinimumBalanceForRentExemption", "getSlot", "getEpochInfo", "getRecentPrioritizationFees", "getGenesisHash", "getVersion",
]);

export async function action({ request }: Route.ActionArgs) {
  const body = await request.text();
  if (body.length > 64_000) return Response.json({ error: "too large" }, { status: 413 });
  let calls: { method?: string }[];
  try { const j = JSON.parse(body); calls = Array.isArray(j) ? j : [j]; } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  if (calls.length > 20 || !calls.every((c) => c.method && ALLOWED.has(c.method))) return Response.json({ error: "method not allowed" }, { status: 403 });
  const upstream = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com"; // read per request: .env loads with the server entry
  const res = await fetch(upstream, { method: "POST", headers: { "content-type": "application/json" }, body });
  return new Response(res.body, { status: res.status, headers: { "content-type": "application/json" } });
}
