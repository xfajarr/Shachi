import { duelSeries, getDuels, getRace, liveCaps } from "~/lib/board.server";
import type { Route } from "./+types/api.board";

// GET /api/board?keep=<duel id>,… (duels; keep = pairs with open positions) | ?kind=race | ?pair=<challenger>--<leader> | ?live=<id>,<id>
export async function loader({ request }: Route.LoaderArgs) {
  const q = new URL(request.url).searchParams;
  try {
    const live = q.get("live");
    if (live) return Response.json(await liveCaps(live.split(",")));
    const pair = q.get("pair");
    if (pair) {
      const [a, b, extra] = pair.split("--");
      if (!a || !b || extra) return Response.json({ error: "pair must be <challenger>--<leader>" }, { status: 400 });
      return Response.json(await duelSeries(a, b));
    }
    if (q.get("kind") === "race") return Response.json(await getRace());
    const keep = (q.get("keep") ?? "").split(",").filter(Boolean).slice(0, 20);
    return Response.json({ duels: await getDuels(keep) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
