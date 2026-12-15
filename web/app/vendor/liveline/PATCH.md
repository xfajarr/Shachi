# liveline 0.0.7, vendored with three small patches

Source: the `liveline@0.0.7` npm package (`dist/index.js`, `dist/index.d.ts`). Changes in `index.js`:

1. `drawDot` stores the live dot's position on the canvas (`canvas.__dot = [x, y]`), so a coin icon can sit on it.
2. Multi-series charts keep `degen` (upstream switches it off): each line gets its own particle bursts on sharp moves.
3. Multi-series charts store each line's live dot in `canvas.__dots[label]` and skip the small text label; Shachi draws the coin icon and a value badge there instead (`components/LiveChart.tsx`).
4. `renderCurve` draws the area fill as a dot matrix (2px squares on a 6px grid, in the line's colour, fading downward) instead of a smooth gradient.
5. Every canvas font (axis labels, values, badges) uses "Mona Sans" instead of "SF Mono", to match the app's number font.
6. The series legend swatches are squares (radius 1) instead of circles, to match the square coin logos.
