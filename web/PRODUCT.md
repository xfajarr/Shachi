# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: judges of the Long Tail hackathon (CoinGecko x Superteam), watching a desktop demo or clicking through it themselves for a few minutes. They need to understand the mechanism at a glance and see live CoinGecko data doing real work.

Secondary: Solana traders who already watch the CoinGecko leaderboard and memecoin categories, playing on devnet or in practice mode.

## Product Purpose

Shachi lets people bet on the CoinGecko market-cap leaderboard itself: whether one coin gains on another, not whether a price goes up. Success for the hackathon is a judge placing a bet within a minute and understanding what they won or lost.

## Positioning

The asset is the gap between coins, read from CoinGecko:

- **Duels:** two neighbours in the top 100 whose market caps are less than 5% apart. The bet is on the gap (challenger cap divided by leader cap): the challenger closes in, or falls back.
- **Races:** the top 4 coins of the Solana Meme category, Monday 00:00 UTC to the next Monday. The bet is that one coin grows faster or slower than the other three.

Payout is a capped spread, `net x clamp(1 + leverage x move, 0, 4)`, so the most you lose is your stake and nobody is liquidated mid-round. A vault is the counterparty.

## Operating Context

- Live data from CoinGecko: markets, categories and market charts. The public API rate-limits (429); a Pro key is used when set.
- Rounds: 5 minutes, 1 day or 1 week for duels; races end at the race end or after 5 minutes.
- Practice mode with a $1,000 balance kept in the browser when no wallet is connected; Solana devnet with a wallet (wallet-adapter). A keeper posts CoinGecko values on-chain and settles due positions.

## Capabilities and Constraints

- Fee 0.4% on the stake. Leverage from 2x to 10x. Payout multiple clamped between 0 and 4 of net stake.
- Bets cannot be closed early. When CoinGecko data is stale or missing, new bets are paused.
- Stack: React Router 8, React 19, plain CSS in `app/app.css`; the chart is a vendored `liveline` canvas component.
- Open: whether the product keeps the name Shachi long-term (the user left the brand open; the submission and repo use Shachi).

## Brand Commitments

- Working name: Shachi (シャチ, orca). The user left logo, theme and name open for the redesign.
- Visual direction pinned by the user on 2026-12-15: pixel-touched crypto dashboards, "a bit pixelated but still clean". See DESIGN.md.
- Voice: plain and honest about money ("Nobody bets on old numbers."). Never join text with middle dots; use layout, words, commas, or ` | ` in page titles.

## Evidence on Hand

- Live CoinGecko market data and charts; the "Data by CoinGecko" attribution.
- No users, volumes, testimonials or audited claims exist. Do not invent them.

## Product Principles

1. Show the gap. The number that moves your money is the gap between coins; it leads every screen.
2. Honest money. Max loss, break-even and the payout cap are visible before a bet, never after.
3. Live or paused, never stale. If CoinGecko data is old, say so and stop taking bets.
4. One minute to the first bet. A judge with no crypto setup can play in practice mode.
