import { useEffect, useRef } from "react";
import { Liveline, type LivelineProps } from "~/vendor/liveline";

// Liveline (vendored 0.0.7, see vendor/liveline/PATCH.md) with each line's coin icon riding its live dot.
// Multi-series lines also get the value badge Liveline only draws for a single line.
export interface Line { id: string; icon: string; color: string; data: { time: number; value: number }[]; value: number }

type Props = Omit<LivelineProps, "series" | "data" | "value"> & { lines: Line[] };

const momentumUp = (l: Line) => l.value >= (l.data[Math.max(0, l.data.length - 6)]?.value ?? l.value);

export function LiveChart({ lines, formatValue, ...rest }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const tags = useRef<Record<string, { icon: HTMLImageElement | null; badge: HTMLSpanElement | null }>>({});
  const multi = lines.length > 1;

  useEffect(() => {
    let raf = 0;
    const follow = () => {
      const el = box.current, c = el?.querySelector("canvas") as (HTMLCanvasElement & { __dot?: number[]; __dots?: Record<string, number[]> }) | null;
      if (el && c) {
        const cr = c.getBoundingClientRect(), er = el.getBoundingClientRect();
        // ponytail: lines that end close together get their icon + badge nudged apart (26px), top to bottom
        const rows: { id: string; x: number; y: number }[] = [];
        for (const id in tags.current) {
          const at = multi ? c.__dots?.[id] : c.__dot;
          const t = tags.current[id];
          if (!at) { t.icon?.style.setProperty("display", "none"); t.badge?.style.setProperty("display", "none"); continue; }
          rows.push({ id, x: cr.left - er.left + at[0], y: cr.top - er.top + at[1] });
        }
        rows.sort((a, b) => a.y - b.y);
        for (let i = 1; i < rows.length; i++) rows[i].y = Math.max(rows[i].y, rows[i - 1].y + 26);
        for (const r of rows) {
          const t = tags.current[r.id];
          for (const [node, dx] of [[t.icon, 0], [t.badge, 20]] as const) {
            if (!node) continue;
            node.style.display = "block";
            node.style.left = `${r.x + dx}px`;
            node.style.top = `${r.y}px`;
          }
        }
      }
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(raf);
  }, [multi]);

  const fmt = formatValue ?? ((v: number) => v.toFixed(2));
  return (
    <div className="livechart" ref={box}>
      <div className="livechart-canvas">
        {multi ? (
          <Liveline {...rest} formatValue={formatValue} data={[]} value={0} series={lines.map((l) => ({ id: l.id, label: l.id, color: l.color, data: l.data, value: l.value }))} />
        ) : lines[0] ? (
          <Liveline {...rest} formatValue={formatValue} color={lines[0].color} data={lines[0].data} value={lines[0].value} />
        ) : null}
      </div>
      {lines.map((l) => (
        <span key={l.id}>
          <img
            ref={(n) => { (tags.current[l.id] ??= { icon: null, badge: null }).icon = n; if (!n) delete tags.current[l.id]; }}
            className="lc-icon" src={l.icon} alt="" />
          {multi && (
            <span ref={(n) => { (tags.current[l.id] ??= { icon: null, badge: null }).badge = n; }}
              className={`lc-badge ${momentumUp(l) ? "up" : "down"}`}>{fmt(l.value)}</span>
          )}
        </span>
      ))}
    </div>
  );
}
