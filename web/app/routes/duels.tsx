import { Arena } from "~/components/Arena";
import { getDuels } from "~/lib/board.server";
import type { Route } from "./+types/duels";

export const meta: Route.MetaFunction = () => [{ title: "Duels | Shachi" }];

// a CoinGecko outage or rate limit shows a paused board instead of an error page; the arena retries
export async function loader() {
  return { duels: await getDuels().catch(() => null) };
}

export default function Duels({ loaderData }: Route.ComponentProps) {
  return <Arena kind="duel" initial={loaderData.duels} />;
}
