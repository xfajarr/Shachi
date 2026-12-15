// Leverage as a strip of pixel squares, three per step from 2x to 10x, lit up to the chosen value. A native range
// input sits on top (invisible) so drag, keyboard and screen readers work as usual.
const PER_STEP = 3;

export function SplashBar({ value, min = 2, max = 10, suggested, onChange }: { value: number; min?: number; max?: number; suggested?: number; onChange: (v: number) => void }) {
  const steps = max - min + 1;
  const lit = (value - min + 1) * PER_STEP;
  const sug = suggested != null ? (suggested - min + 1) * PER_STEP - 1 : -1;
  return (
    <span className="levbar">
      <span className="lev-cells" aria-hidden="true">
        {Array.from({ length: steps * PER_STEP }, (_, i) => (
          <i key={i} className={`${i < lit ? "on" : ""} ${i === lit - 1 ? "edge" : ""} ${i === sug ? "sug" : ""}`} />
        ))}
      </span>
      <span className="lev-ticks" aria-hidden="true">
        {Array.from({ length: steps }, (_, i) => <span key={i} className={min + i === value ? "cur" : ""}>{min + i}x</span>)}
      </span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label="Leverage" aria-valuetext={`${value}x`} />
    </span>
  );
}
