# Design

Pinned by the user: pixel-touched crypto dashboards ("a bit pixelated but still clean"). A clean dark trading
screen; pixels only mark what is alive: the gap, the race, the leverage. Tokens live at the top of `app/app.css`.

## Colour

- Ground `--bg #08080a`; panels `--panel #111114` with 1px `--line #222228` hairlines; raised `--raised #18181c`.
- Text `--ink #f4f4f5`, secondary `--muted #a1a1aa`, tertiary `--dim #85858f` (all at least 4.5:1 on panels).
- Blue is the one accent, in two strengths. `--accent #2f6bf5` fills things that carry white text: the logo tile and
  the primary button (4.6:1). `--accent-hi #6b9bff` is for lines, lit meter cells, focus rings and
  accent text on dark panels (6.9:1). Never put white text on the light blue.
- Green `--up` and red `--down` are for money and direction only, always as text on a 12% tint of the same hue
  (`.tag.up`, `.tag.down`), never white on a solid colour.
- Race coins get one colour each (`RACE_COLORS` in `Arena.tsx`: green, orange, pink, yellow), shared by their podium
  pillar, chart line and ticket pick.

## Type

- Geist for words; Mona Sans for every number (tabular figures, also inside the chart canvas), tickers and chips;
  Silkscreen (pixel) only for the landing kicker, never for numbers.
- Headings 28px/700 at -0.03em; panel titles 15px/600; body 15px; helper 13px; chips 12px Mona Sans.

## Pixel devices

- Pixel art is drawn from character grids (`components/Pixel.tsx`): the orca mark on a blue tile, nav icons, the
  up/down side arrows. Add marks there, not as image files.
- Chart fills are a dot matrix (vendored liveline patch 4): 2px squares on a 6px grid fading downward.
- Meters are square cells (`.cells`, the 27-cell leverage strip): lit cells light blue, the current cell white.
- Coin logos are always rounded squares (radius about a quarter of the size) on a `--raised` tile, never circles;
  large spots use CoinGecko's 250px logo (`bigImg`), lists the 64px one. Logos are never pixelated or blurred.
- Race podium: night-sky panel with pixel stars, pillars filled with a dithered square pattern in the coin colour.

## Components

- Panels: 18px radius, 18px padding, no shadows, no nested cards; tables use hairline rows, not cards.
- Segmented controls (`.seg`) for windows and rounds; chips (`.chips`) for stake presets.
- Side buttons: tinted green or red fill with a coloured border when chosen.
- Chips (`.tag`): 13px semibold on a tint with a 1px ring of the same hue; never faded with their parent.
- Duel header is a face-off: chaser left, leader right (logo, rank, symbol, name, market cap, 24h volume), the gap in the middle.
- The duel list and the ticket fill the screen height (`useFitHeight`); their contents scroll inside.
- One blue primary button per screen (`.cta`), always in view: pinned at the foot of the ticket on desktop (the fields scroll above it), a fixed bottom bar on one column. The wallet button is white.
- Copy is short: labels and numbers, no explainer sentences. A side's meaning lives in its tooltip.

## Motion

- One ticker runs full width above the top bar on every page, the same everywhere (race field vs the pack, then the closest duels; `components/Ticker.tsx`) (120s loop, pauses on hover); the live dot blinks in two steps; podium pillars grow to their
  height. All stop under `prefers-reduced-motion`.
- Everything else is colour and background transitions at 0.2s.

## Don't

- No gradient text, glass, glows or coloured side borders.
- Never join text with middle dots; use layout, words, commas, or ` | ` in page titles.
