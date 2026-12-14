// Leverage as a wave that fills blue, with the orca's head as the handle. A native range input sits on top
// (invisible) so drag, keyboard and screen readers work as usual.
const WAVE = "M8 24 Q24.5 10 41 24 T74 24 T107 24 T140 24 T173 24 T206 24 T239 24 T272 24";

export function SplashBar({ value, min = 2, max = 10, onChange }: { value: number; min?: number; max?: number; onChange: (v: number) => void }) {
  const x = 8 + ((value - min) / (max - min)) * 264;
  return (
    <span className="splash">
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label="Splash (leverage)" />
      <svg viewBox="0 0 280 56" aria-hidden="true">
        <defs><clipPath id="splash-fill"><rect x="0" y="0" width={x} height="56" /></clipPath></defs>
        <path d={WAVE} stroke="#2a2d35" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path d={WAVE} stroke="#3a87fa" strokeWidth="8" fill="none" strokeLinecap="round" clipPath="url(#splash-fill)" />
        <g transform={`translate(${x} 24)`}>
          <circle r="13" fill="#fff" />
          <ellipse cx="4" cy="-4" rx="4.5" ry="3" fill="#0a0908" />
          <circle cx="-14" cy="-12" r="2.5" fill="#3a87fa" />
          <circle cx="-19" cy="-5" r="1.8" fill="#3a87fa" />
        </g>
        <text x="8" y="52">{min}x</text>
        <text x="140" y="52" textAnchor="middle">{Math.round((min + max) / 2)}x</text>
        <text x="272" y="52" textAnchor="end">{max}x</text>
      </svg>
    </span>
  );
}
