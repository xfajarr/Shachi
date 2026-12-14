import { Arena } from "~/components/Arena";
import { getDuels } from "~/lib/board.server";
import type { Route } from "./+types/duels";

export const meta: Route.MetaFunction = () => [{ title: "Duels · Shachi" }];

export async function loader() {
  return { duels: await getDuels() };
}

export default function Duels({ loaderData }: Route.ComponentProps) {
  return <Arena kind="duel" initial={loaderData.duels} />;
}
