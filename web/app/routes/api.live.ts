import { streamAvailable, subscribeCaps } from "~/lib/cgStream.server";
import type { Route } from "./+types/api.live";

const ID = /^[a-z0-9-]{1,80}$/;

// GET /api/live?ids=<id>,<id>: CoinGecko WebSocket market-cap ticks as server-sent events. The key stays on the server.
export function loader({ request }: Route.LoaderArgs) {
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean);
  if (!ids.length || ids.length > 8 || !ids.every((id) => ID.test(id))) return Response.json({ error: "ids must be 1-8 CoinGecko coin ids" }, { status: 400 });
  if (!streamAvailable()) return Response.json({ error: "CoinGecko stream unavailable" }, { status: 503 });

  const enc = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (s: string) => { try { controller.enqueue(enc.encode(s)); } catch { stop(); } };
      write("retry: 2000\n\n");
      const unsub = subscribeCaps(ids, (t) => write(`data: ${JSON.stringify(t)}\n\n`));
      const beat = setInterval(() => write(": keepalive\n\n"), 15e3);
      stop = () => { clearInterval(beat); unsub(); };
      request.signal.addEventListener("abort", () => { stop(); try { controller.close(); } catch {} });
    },
    cancel() { stop(); },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no", connection: "keep-alive" } });
}
