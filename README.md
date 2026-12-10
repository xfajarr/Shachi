<div align="center">
  <img src="docs/assets/shachi-logo.png" width="420" alt="Shachi" />

  <p><strong>Trade the CoinGecko leaderboard. Bet on which coin overtakes the other.</strong></p>

  <p>
    <img alt="Solana devnet" src="https://img.shields.io/badge/solana-devnet-9945ff" />
    <img alt="Data by CoinGecko" src="https://img.shields.io/badge/data-CoinGecko-8dc63f" />
    <img alt="Anchor 0.32.1" src="https://img.shields.io/badge/anchor-0.32.1-2563eb" />
  </p>

  <p>
    <a href="#how-it-works">How it works</a> |
    <a href="#how-coingecko-api-is-used">How CoinGecko API is used</a> |
    <a href="#how-solana-is-used">How Solana is used</a> |
    <a href="#run-it-locally">Run it locally</a>
  </p>
</div>

---

Built for the **CoinGecko × Superteam Long Tail** hackathon, Trading track.

## TL;DR

- **Duels:** two coins sitting next to each other on the CoinGecko top 100, less than 5% apart. Back the challenger to **overtake**, or the leader to **hold**.
- **Races:** the top four coins of a CoinGecko category race for a week. Back the one that **grows most**. A red week still has a winner.
- **You only risk your stake.** No liquidation before your round ends; profit is capped at about 3x.
- **CoinGecko is the referee.** Market caps, ranks, category fields and live market-cap ticks all come from the CoinGecko API.

| Duels | Races |
| --- | --- |
| ![Duels screen](docs/assets/shachi-duels.png) | ![Races screen](docs/assets/shachi-races.png) |
| ![Landing page](docs/assets/shachi-landing.png) | ![How a duel works](docs/assets/shachi-how.png) |

## The problem

Leaderboard flips are something people already bet on: Polymarket lists markets such as "HYPE flips SOL" and "SOL flips ETH" that name CoinGecko as the resolution source. Those markets are settled by people reading coingecko.com, with disputes going to a token-holder vote, and they are all-or-nothing.

Neighbours on the leaderboard swap places constantly. In the 30 days to 10 Dec 2026, JUP and POL (#82 and #81) passed each other **44 times**, and more than 50 top-100 neighbours were within 5% of each other (CoinGecko data). Shachi turns those races into markets that settle from CoinGecko data automatically, with a payout that grows with the move.

## How it works

### Duels

Each duel tracks one number: the **market-cap gap** between the challenger and the leader, shown in percent. Above 0% means the challenger is bigger.

- **"OKB overtakes"** earns when the gap moves in OKB's favour.
- **"QNT holds"** earns when QNT pulls further ahead.
- Rounds: 5 minutes (demo), 1 day or 1 week.

The list of duels is built live from CoinGecko's top 100: neighbours within 5%, with stablecoins, wrapped and staked copies and fund tokens left out.

### Races

The field is the top four coins of a CoinGecko category by market cap (this week: Solana Meme). Each coin's score is its market-cap growth since Monday 00:00 UTC divided by the field's average growth. Back a coin; you earn if it beats the field.

### Leverage, in one table

Leverage is a multiplier on how much each 1% of movement is worth. With **$100 at 5x, backing the challenger**:

| At the end of the round, the challenger… | You receive |
| --- | --- |
| gains 60% or more on the leader | $400 (the cap, +$300) |
| gains 2% | about $110 |
| doesn't move | about $100, minus the 0.4% fee |
| loses 10% | about $50 |
| loses 20% or more | $0, and never less |

Nothing can close the position early: only the value at the end of the round counts. The app suggests a leverage per market so that a normal day moves the stake by about 25%.

### Who pays the winners

Every position is a **fully collateralized spread**. When a position opens, the vault locks the maximum payout, so winners are always paid. The vault is the counterparty: it keeps stakes that end at $0, earns the 0.4% open fee and a volatility markup, and caps its exposure per side. On devnet the vault holds test dollars.

## How CoinGecko API is used

CoinGecko is the only market data source for Duels and Races. All calls run on the server with the key from `COINGECKO_PRO_API_KEY`; the browser never sees it.

| What | Endpoint | Where |
| --- | --- | --- |
| Duel list: ranks and market caps of the top 100 | `GET /coins/markets?order=market_cap_desc&per_page=100` | `app/src/lib/server/board.ts` (`getDuels`) |
| Race field: top 4 of a category | `GET /coins/markets?category=solana-meme-coins&per_page=4` | `getRace` |
| History: 30 days hourly plus the last day at 5-minute resolution | `GET /coins/{id}/market_chart?days=30` and `?days=1` | `duelSeries`, `getRace` |
| Live snapshot (fallback) | `GET /simple/price?include_market_cap=true` | `liveCaps` |
| **Real-time market caps** | **WebSocket `wss://stream.coingecko.com/v1`, channel `CGSimplePrice`** | `app/src/lib/server/cgStream.ts`, relayed to the browser by `GET /api/live` (server-sent events) |
| Coin logos and the price tape | `GET /coins/markets?ids=…` | `app/src/lib/server/coins.ts` |

CoinGecko data drives every number a trader sees and every settlement:

- **Which markets exist:** duels are the top-100 neighbours within 5%; race fields are CoinGecko category rankings.
- **Pricing:** volatility of each market-cap gap comes from CoinGecko history and sets the price of the spread and the suggested leverage.
- **Live chart:** one shared WebSocket connection per server streams market-cap ticks (about every 10 seconds) into the liveline chart.
- **Settlement:** positions settle on CoinGecko market caps at the end of the round.

Every screen that shows CoinGecko data carries "Data by CoinGecko".

## How Solana is used

- **Settlement program on devnet.** An Anchor program with vaults, fully collateralized call and put spreads, early close and permissionless settlement. Program `7ENCBUJDm1Pc12oK6pFZ3UvjRuDgTxLfFTwFmY6NqWZo`.
- **Wallets.** Phantom, Solflare and Backpack through the Solana wallet adapter; balances are read over a server-side RPC proxy.
- **Authority-posted oracle.** The program has an oracle account (`SimOracle`: a ring buffer of timestamped values that positions settle against). The CoinGecko oracle market (see Roadmap) writes each duel's market-cap gap into an account like it, with a hash of the CoinGecko response, so anyone can check the settlement.

## Run it locally

**Prerequisites:** Node.js 24+, pnpm 10.33.2.

```bash
pnpm install
pnpm --filter @pango/sdk build        # uses the committed IDL
cp app/.env.example app/.env          # then set COINGECKO_PRO_API_KEY
pnpm --filter app dev                 # http://localhost:3000, then open /duels or /races
```

| Variable (`app/.env`) | Needed for |
| --- | --- |
| `COINGECKO_PRO_API_KEY` | Duels, Races and the live WebSocket stream. Without it the app falls back to CoinGecko's public API (rate-limited) and polling. |
| `SOLANA_RPC_URL` | Server-side RPC behind `/api/rpc` (wallet balances) |
| `NEXT_PUBLIC_SOLANA_WS` | Optional websocket for transaction confirmations |
| `PANGO_API_ORIGIN` | Optional: API for the devnet faucet |

Checks:

```bash
cd app && pnpm exec tsc --noEmit -p . && pnpm exec eslint src && pnpm build
```

<details>
<summary><strong>Program, keeper and devnet addresses</strong></summary>

| Component | Responsibility |
| --- | --- |
| `programs/pango` | Anchor program: vaults, positions, Pyth and sim oracles, fixed-point Black-Scholes pricing |
| `apps/worker` | Keeper: volatility, settlement, sim price publishing |
| `apps/api` | Devnet faucet and sim scenario schedule |
| `packages/sdk` | IDL, types, PDA helpers |

| | Devnet address |
| --- | --- |
| Program `pango` | `7ENCBUJDm1Pc12oK6pFZ3UvjRuDgTxLfFTwFmY6NqWZo` |
| Test dollar mint (pangoUSD) | `FAwCjbkUKabtZeoEKo1LvUso7sU9ceehz4bd6TAhbvTE` |
| pangoUSD vault | `CBWQk7Gz8umWRtaRxXQZxDCYtjbip1bpdJjW3ryXdQLx` |
| Sim oracle | `4C7KMcTExB9813Bx2tZZinZnRTNxF2pcNWjebwJopRtc` |

```bash
pnpm build:sdk                        # anchor build + IDL sync + SDK
cargo test -p pango                   # Rust unit tests
pnpm --filter @pango/sdk test:vault   # LiteSVM: vaults and positions
```

Program guarantees: each position's maximum payout is locked when it opens (total locked capped at 80% of the vault, 40% per side); withdrawals cannot touch locked funds; pausing never blocks settlement. Not audited. Devnet only.
</details>

## Roadmap

1. CoinGecko oracle market on-chain: one gap account per duel, keeper posts CoinGecko snapshots with a response hash, settlement requires 3 consecutive hourly snapshots and an on-chain pool price check (stops a data glitch from paying out).
2. Duels and Races positions opened and settled through the program on devnet.
3. Category races beyond Solana Meme (AI agents, RWA, DePIN).
4. Challenge a friend with a Solana Action (Blink).

## Attribution

Data provided by [CoinGecko](https://www.coingecko.com/en/api). Shachi is an independent project and is not affiliated with or endorsed by CoinGecko.
