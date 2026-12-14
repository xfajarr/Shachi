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

- **Duels:** two coins sitting next to each other on the CoinGecko top 100, less than 5% apart. Back the challenger to **pass**, or the leader to **hold**.
- **Races:** the top four coins of a CoinGecko category race for a week. Back a coin to **beat the pack**, or to **fall behind**. A red week still has a winner.
- **You only risk your stake.** No liquidation before your round ends; profit is capped at about 3x.
- **CoinGecko is the referee.** Market caps, ranks, category fields and live market-cap ticks all come from the CoinGecko API.

| Races | Duels |
| --- | --- |
| ![Races screen](docs/assets/shachi-races.png) | ![Duels screen](docs/assets/shachi-duels.png) |
| ![Landing page](docs/assets/shachi-landing.png) | ![My pod](docs/assets/shachi-pod.png) |

## The problem

Leaderboard flips are something people already bet on: Polymarket lists markets such as "HYPE flips SOL" and "SOL flips ETH" that name CoinGecko as the resolution source. Those markets are settled by people reading coingecko.com, with disputes going to a token-holder vote, and they are all-or-nothing.

Neighbours on the leaderboard swap places constantly. In the 30 days to 10 Dec 2026, JUP and POL (#82 and #81) passed each other **44 times**, and more than 50 top-100 neighbours were within 5% of each other (CoinGecko data). Shachi turns those races into markets that settle from CoinGecko data automatically, with a payout that grows with the move.

## How it works

### Duels

Each duel tracks one number: the **market-cap gap** between the challenger and the leader, shown in percent. Above 0% means the challenger is bigger.

- **"OKB passes"** earns when the gap moves in OKB's favour.
- **"QNT holds"** earns when QNT pulls further ahead.
- Rounds: 5 minutes (demo), 1 day or 1 week.

The list of duels is built live from CoinGecko's top 100: neighbours within 5%, with stablecoins, wrapped and staked copies and fund tokens left out.

### Races

The field is the top four coins of a CoinGecko category by market cap (this week: Solana Meme). Each coin's score is its market-cap growth since Monday 00:00 UTC divided by the field's average growth. Back a coin to beat the pack (its score rises) or to fall behind (its score drops).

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

Every position is **fully collateralized**. When a position opens, the vault locks its maximum payout (4x the stake after fees), and it can't take a position it couldn't pay, so winners are always paid. The vault is the counterparty: it keeps the stakes that end at $0 and the 0.4% open fee. On devnet it holds test USD.

## How CoinGecko API is used

CoinGecko is the only market data source for Duels and Races. All calls run on the server with the key from `COINGECKO_PRO_API_KEY`; the browser never sees it.

| What | Endpoint | Where |
| --- | --- | --- |
| Duel list: ranks, market caps and logos of the top 100 | `GET /coins/markets?order=market_cap_desc&per_page=100` | `web/app/lib/board.server.ts` (`getDuels`) |
| Race field: top 4 of a category | `GET /coins/markets?category=solana-meme-coins&per_page=4` | `getRace` |
| History: 30 days hourly plus the last day at 5-minute resolution | `GET /coins/{id}/market_chart?days=30` and `?days=1` | `duelSeries`, `getRace` |
| Live snapshot (fallback) | `GET /simple/price?include_market_cap=true` | `liveCaps` |
| **Real-time market caps** | **WebSocket `wss://stream.coingecko.com/v1`, channel `CGSimplePrice`** | `web/app/lib/cgStream.server.ts`, relayed to the browser by `GET /api/live` (server-sent events) |
| Coins that left the top 100 but still have an open position | `GET /coins/markets?ids=…` | `getDuels` |

CoinGecko data drives every number a trader sees and every settlement:

- **Which markets exist:** duels are the top-100 neighbours within 5%; race fields are CoinGecko category rankings.
- **Pricing:** volatility of each market-cap gap comes from CoinGecko history and sets the price of the spread and the suggested leverage.
- **Live chart:** one shared WebSocket connection per server streams market-cap ticks (about every 10 seconds) into a [Liveline](https://www.npmjs.com/package/liveline) chart in degen mode, with each coin's logo and value riding its line.
- **Settlement:** positions settle on CoinGecko market caps at the end of the round.

Every screen that shows CoinGecko data carries "Data by CoinGecko".

## How Solana is used

The `shachi` Anchor program (`programs/shachi`) holds the money and the rules:

- **Markets are CoinGecko numbers on-chain.** A keeper posts each market's value (a duel's market-cap ratio, or a race coin's growth vs the pack) into a `Market` account, with a SHA-256 of the CoinGecko numbers it was computed from (market caps, or the race's growth figures). Each market keeps its last 24 values.
- **Positions:** `open_position` moves the stake into the vault and records entry value, side, leverage and round end. Payout at settlement is `stake after fee × clamp(1 + leverage × move, 0, 4)`.
- **Settlement is permissionless:** after the round ends anyone can call `settle_position`; it uses the first value posted after expiry (within 30 minutes) and pays the owner from the vault. If no value arrives in that window, the stake is refunded.
- **Test USD:** the program owns a 6-decimal test USD mint with a devnet faucet (`faucet` tops a wallet up to 1,000).
- **Keeper:** runs inside the web server (`web/app/lib/keeper.server.ts`). Every minute it posts the value of every listed duel and race coin, keeps posting duels that still have open positions, and settles positions whose round has ended.
- **Wallets:** Phantom, Solflare and Backpack through the Solana wallet adapter. Without a wallet the app runs in practice mode (balance in the browser) so anyone can try it.

| Devnet | Address |
| --- | --- |
| Program `shachi` | `HMN1aRWQcAGJjp6d952oPGMJZe17NPQUw7iGUFe5czZF` |
| Config | `C7UE3U2gStEVs7rAZ1ZRfdc8xyUEhmRgaULWqHvmYFZY` |
| Test USD mint | `4u24gNEFcY1a7n4ShQ4rgDc1MHUvnW6aFjVWhvM32GPz` |
| Vault | `Bi7XprYm6s1X7TaHGFvivYnrfbB2neN1ippG7xsmzUSa` |
| Keeper | `Ck5QBQQnoVqA7bqnPa3BuYaeN2Kkf6et7HGBujVgP1Dy` |

## Run it locally

**Prerequisites:** Node.js 24+, pnpm 10.33.2.

```bash
pnpm install
cp web/.env.example web/.env          # then set COINGECKO_PRO_API_KEY
pnpm --filter @shachi/web dev         # http://localhost:5173, then open /races or /duels
```

| Variable (`web/.env`) | Needed for |
| --- | --- |
| `COINGECKO_PRO_API_KEY` | Duels, Races and the live WebSocket stream. Without it the app falls back to CoinGecko's public API (rate-limited) and polling. |
| `KEEPER_KEYPAIR` or `KEEPER_SECRET` | Turns on the keeper (posting values, settling). Must be the program's keeper key. |
| `SOLANA_RPC_URL` | Server-side devnet RPC for the keeper. Defaults to the public endpoint. |

The web app is [React Router 8](https://reactrouter.com) (framework mode, the successor of Remix) with server loaders and resource routes; `pnpm --filter @shachi/web build && pnpm --filter @shachi/web start` runs the production build.

Checks:

```bash
cd web && pnpm typecheck && pnpm build
```

<details>
<summary><strong>Program</strong></summary>

| Instruction | Who | What |
| --- | --- | --- |
| `initialize` | admin, once | config, test USD mint and vault |
| `seed_vault` | admin | adds test USD liquidity |
| `faucet` | anyone | tops a wallet up to 1,000 test USD |
| `post_value` | keeper | CoinGecko value + response hash for one market |
| `open_position` | trader | stake, side, 2x to 10x, round of 5 minutes to 8 days |
| `settle_position` | anyone | pays out after the round, closes the position |

```bash
cargo test -p shachi                  # payout and settlement unit tests
# devnet needs SBPFv3; deploy with an Agave 4.x CLI
cargo build-sbf --manifest-path programs/shachi/Cargo.toml --tools-version v1.58 --arch v3
anchor idl build -p shachi -o target/idl/shachi.json
node web/scripts/setup.mjs <admin keypair> <keeper pubkey>   # config, mint, vault, seed liquidity
node --env-file=web/.env web/scripts/e2e.mjs <trader keypair>   # faucet, open a 5-minute position, wait for the keeper to settle
```

Not audited. Devnet only.
</details>

## Roadmap

1. Harder settlement: require several consecutive keeper values (and more than one keeper) before a payout, so one bad CoinGecko read can't settle a round.
2. Category races beyond Solana Meme (AI agents, RWA, DePIN).
3. Challenge a friend with a Solana Action (Blink).

## Attribution

Data provided by [CoinGecko](https://www.coingecko.com/en/api). Shachi is an independent project and is not affiliated with or endorsed by CoinGecko.
