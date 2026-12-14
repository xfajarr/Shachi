const nf = (d: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export const usd = (n: number, d = 2) => (n < 0 ? "−" : "") + "$" + nf(d).format(Math.abs(n));
export const signedUsd = (n: number, d = 2) => (n >= 0 ? "+" : "−") + "$" + nf(d).format(Math.abs(n));
export const signedPct = (x: number, d = 2) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(d) + "%";
export const compactUsd = (n: number) => "$" + new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);

export function countdown(ms: number) {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d}d ${String(h).padStart(2, "0")}h`;
  if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}
