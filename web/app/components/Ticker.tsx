// The strip above the top bar. It lives in the shell, so it stays the same on every page: the race field's
// growth vs the pack, then the closest duels. Refreshes from the board API every two minutes.
import { useEffect, useState } from "react";
import { getJson, raceIndex, type Duel, type Race } from "~/lib/board";
import { signedPct } from "~/lib/format";

interface Item { key: string; img: string; label: string; value: string; tone: string }

const REFRESH_MS = 120e3;

export function Ticker() {
  const [race, setRace] = useState<Race | null>(null);
  const [duels, setDuels] = useState<Duel[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let on = true;
    const load = () => Promise.allSettled([
      getJson<Race>("/api/board?kind=race").then((r) => { if (on) setRace(r); }),
      getJson<{ duels: Duel[] }>("/api/board").then((r) => { if (on) setDuels(r.duels); }),
    ]).then((rs) => { if (on) setFailed(rs.every((r) => r.status === "rejected")); });
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { on = false; clearInterval(id); };
  }, []);

  const index = race?.t.length ? raceIndex(race) : null;
  const items: Item[] = [
    ...(race?.field ?? []).map((c, i) => {
      const v = index ? (index[i] - 1) * 100 : null;
      return { key: `r-${c.id}`, img: c.image, label: c.symbol, value: v == null ? "…" : `${signedPct(v, 1)} vs pack`, tone: v == null ? "" : v >= 0 ? "up" : "down" };
    }),
    ...(duels ?? []).map((d) => ({
      key: `d-${d.id}`, img: d.challenger.image, label: `${d.challenger.symbol}/${d.leader.symbol}`,
      value: `${Math.abs((d.ratio - 1) * 100).toFixed(2)}% ${d.ratio < 1 ? "to go" : "ahead"}`, tone: d.ratio < 1 ? "" : "up",
    })),
  ];

  return (
    <div className="ticker" aria-label="Live from CoinGecko">
      <div className="tk-track">
        {items.length === 0 ? <span className="tk-item muted">{failed ? "CoinGecko is busy. Retrying…" : "Loading CoinGecko…"}</span> : (
          <div className="tk-run">
            {[0, 1].map((copy) => (
              <span key={copy} className="tk-set" aria-hidden={copy === 1 || undefined}>
                {items.map((t) => (
                  <span key={t.key} className="tk-item">
                    <img src={t.img} alt="" width={18} height={18} />
                    <b>{t.label}</b>
                    <span className={t.tone}>{t.value}</span>
                  </span>
                ))}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
