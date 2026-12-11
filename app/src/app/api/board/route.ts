import { NextResponse, type NextRequest } from "next/server";
import { duelSeries, getDuels, getRace, liveCaps } from "@/lib/server/board";

export const dynamic = "force-dynamic";

// GET /api/board?keep=<duel id>,… (duels; keep = pairs with open positions) | ?kind=race | ?pair=<challenger>--<leader> | ?live=<id>,<id>
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try {
    const live = q.get("live");
    if (live) return NextResponse.json(await liveCaps(live.split(",")));
    const pair = q.get("pair");
    if (pair) {
      const [a, b, extra] = pair.split("--");
      if (!a || !b || extra) return NextResponse.json({ error: "pair must be <challenger>--<leader>" }, { status: 400 });
      return NextResponse.json(await duelSeries(a, b));
    }
    if (q.get("kind") === "race") return NextResponse.json(await getRace());
    const keep = (q.get("keep") ?? "").split(",").filter(Boolean).slice(0, 20);
    return NextResponse.json({ duels: await getDuels(keep) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
