import { Arena } from "~/components/Arena";
import { getRace } from "~/lib/board.server";
import type { Route } from "./+types/races";

export const meta: Route.MetaFunction = () => [{ title: "Races · Shachi" }];

export async function loader() {
  return { race: await getRace() };
}

export default function Races({ loaderData }: Route.ComponentProps) {
  return <Arena kind="race" initial={loaderData.race} />;
}
