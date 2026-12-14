import "./env.server";

// One CoinGecko WebSocket (CGSimplePrice) per server process, shared by every open chart.
// The key stays here; browsers get the ticks over SSE from /api/live.
export interface CapTick { i: string; m: number; p: number; t: number }
type Listener = (t: CapTick) => void;

const CHANNEL = JSON.stringify({ channel: "CGSimplePrice" });
const listeners = new Map<Listener, Set<string>>();
const wanted = new Set<string>();
let ws: WebSocket | null = null;
let ready = false;
let backoff = 1000;

const send = (o: unknown) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(o));
const setTokens = (ids: string[]) => {
  if (ready && ids.length) send({ command: "message", identifier: CHANNEL, data: JSON.stringify({ coin_id: ids, vs_currencies: ["usd"], action: "set_tokens" }) });
};

function connect() {
  const key = process.env.COINGECKO_PRO_API_KEY;
  if (!key || ws) return;
  const sock = new WebSocket(`wss://stream.coingecko.com/v1?x_cg_pro_api_key=${encodeURIComponent(key)}`);
  ws = sock;
  sock.onopen = () => send({ command: "subscribe", identifier: CHANNEL });
  sock.onmessage = (e) => {
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(String(e.data)); } catch { return; }
    if (msg.type === "confirm_subscription") { ready = true; backoff = 1000; setTokens([...wanted]); return; }
    const d = (msg.message ?? msg) as { c?: string; i?: string; m?: number; p?: number; t?: number };
    if (d.c !== "C1" || !d.i || !d.m) return;
    const tick: CapTick = { i: d.i, m: d.m, p: d.p ?? 0, t: (d.t ?? Date.now() / 1000) * 1000 };
    for (const [fn, ids] of listeners) if (ids.has(tick.i)) fn(tick);
  };
  sock.onclose = () => {
    if (ws === sock) { ws = null; ready = false; }
    if (listeners.size) setTimeout(connect, (backoff = Math.min(backoff * 2, 30e3)));
  };
  sock.onerror = () => sock.close();
}

/** Stream market-cap ticks for these coins. Returns the unsubscribe function. */
export function subscribeCaps(ids: string[], fn: Listener): () => void {
  listeners.set(fn, new Set(ids));
  const fresh = ids.filter((id) => !wanted.has(id));
  fresh.forEach((id) => wanted.add(id));
  connect();
  setTokens(fresh);
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    // ponytail: last viewer gone, drop the socket; tokens are re-sent on the next connect
    ws?.close();
    ws = null;
    ready = false;
    wanted.clear();
  };
}

export const streamAvailable = () => Boolean(process.env.COINGECKO_PRO_API_KEY);
