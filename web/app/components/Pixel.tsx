// Pixel art drawn from character grids: one char per pixel, "." is empty. Rendered as crisp SVG rects, so the
// marks stay sharp at any size and need no image files.
type Grid = { rows: string[]; colors: Record<string, string> };

export function Pixel({ art, size = 2, className, title }: { art: Grid; size?: number; className?: string; title?: string }) {
  const w = Math.max(...art.rows.map((r) => r.length));
  const h = art.rows.length;
  const rects: React.ReactNode[] = [];
  art.rows.forEach((row, y) => {
    // merge runs of one colour into a single rect
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let n = 1;
      while (row[x + n] === c) n++;
      if (c !== "." && art.colors[c]) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={n} height={1} fill={art.colors[c]} />);
      x += n;
    }
  });
  return (
    <svg className={className} width={w * size} height={h * size} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {rects}
    </svg>
  );
}

const INK = "#0b0c06";
export const ORCA: Grid = {
  colors: { k: INK, w: "#ffffff" },
  rows: [
    "......kk........",
    ".....kkk........",
    "....kkkk........",
    "..kkkkkkkkkkk...",
    ".kkkkkkkkkwwkkk.",
    "kkkkkkkkkkkkkkkk",
    "kkkwwwwwwkkkkkk.",
    ".kkkwwwwwwwkk...",
    "kk..kkkkkkk.....",
    "k...............",
  ],
};

export const FLAME: Grid = {
  colors: { o: "#fb923c", y: "#fde047" },
  rows: ["....o.....", "...oo.....", "...ooo..o.", "..oooo.oo.", ".ooooyooo.", ".oooyyooo.", ".ooyyyyoo.", ".ooyyyyoo.", "..ooyyoo..", "...oooo..."],
};

export const VERSUS: Grid = {
  colors: { b: "#7ea6ff", w: "#c9cbd3" },
  rows: ["b........b", ".b......b.", "..b....b..", "...b..b...", "....bb....", "....bb....", "...b..b...", ".ww....ww.", "ww......ww", "w........w"],
};

export const POD: Grid = {
  colors: { p: "#f472b6" },
  rows: ["........pp", "........pp", ".....pp.pp", ".....pp.pp", "..pp.pp.pp", "..pp.pp.pp", "..pp.pp.pp", "..pp.pp.pp", "..........", ".........."],
};

export const UP: Grid = {
  colors: { a: "currentColor" },
  rows: ["...aa...", "..aaaa..", ".aaaaaa.", "aaaaaaaa", "..aaaa..", "..aaaa..", "..aaaa.."],
};

export const DOWN: Grid = { colors: UP.colors, rows: [...UP.rows].reverse() };

/** CoinGecko serves each logo at 25px ("thumb"); scaled up with pixelated rendering it becomes a pixel-art coin. */
