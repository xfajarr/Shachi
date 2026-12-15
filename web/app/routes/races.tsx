import { Arena } from "~/components/Arena";
import { getRace } from "~/lib/board.server";
import type { Route } from "./+types/races";

export const meta: Route.MetaFunction = () => [{ title: "Races | Shachi" }];

// a CoinGecko outage or rate limit shows a paused race instead of an error page; the arena retries
export async function loader() {
  return { race: await getRace().catch(() => null) };
}

export default function Races({ loaderData }: Route.ComponentProps) {
  return <Arena kind="race" initial={loaderData.race} />;
}
