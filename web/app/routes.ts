import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  layout("routes/shell.tsx", [
    route("races", "routes/races.tsx"),
    route("duels", "routes/duels.tsx"),
    route("portfolio", "routes/portfolio.tsx"),
  ]),
  route("api/board", "routes/api.board.ts"),
  route("api/live", "routes/api.live.ts"),
  route("api/rpc", "routes/api.rpc.ts"),
] satisfies RouteConfig;
