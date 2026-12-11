"use client";

// Duels and Races share one screen: a CoinGecko-backed underlying (market-cap ratio, or race index),
// its chart, and a Pango-style ticket (capped payout, no liquidation before the round ends).
import { useEffect, useMemo, useState } from "react";
import { Liveline } from "liveline";
import { DotGlow } from "./DotGlow";
import { LeverageSlider } from "./LeverageSlider";
import { Slide } from "./Slide";
import { TokenLogo } from "./TokenLogo";
import { useToast } from "./Toasts";
import { hourlyVol, openBet, raceIndex, raceIndexSeries, ROUNDS, suggestedLev, type Bet, type Duel, type Live, type Race, type RoundId, type Series } from "@/lib/board";
import { payoutAt, quote, type Side } from "@/lib/pricing";
import { countdown, signedUsd, usd } from "@/lib/format";
import { useBets } from "@/lib/useBets";

const RACE_COLORS = ["#3a87fa", "#f5b94a", "#34d399", "#f472b6"];
const QUICK = [25, 100, 250, 500];
const pending = new Set<string>();
const DAY = 86400;
const LIVE = { label: "Live", secs: 3600 };
const WINDOWS = { duel: [LIVE, { label: "1D", secs: DAY }, { label: "7D", secs: 7 * DAY }, { label: "30D", secs: 30 * DAY }], race: [LIVE, { label: "1D", secs: DAY }] };
const gapPct = (x: number, d = 2) => `${x >= 1 ? "+" : ""}${((x - 1) * 100).toFixed(d)}%`;
const compact = (n: number) => "$" + new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 3 }).format(n);
const pctOf = (x: number, d = 2) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)}%`;

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j as T;
}

export function Arena({ kind }: { kind: "duel" | "race" }) {
  const toast = useToast();
  const { balance, bets, place, settle } = useBets();
  const [duels, setDuels] = useState<Duel[] | null>(null);
  const [race, setRace] = useState<Race | null>(null);
  const [sel, setSel] = useState(0);
  const [series, setSeries] = useState<Series | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [side, setSide] = useState<Side>("long");
  const [raw, setRaw] = useState("100");
  const [lev, setLev] = useState<number | null>(null);
  const [round, setRound] = useState<RoundId | "race">(kind === "race" ? "race" : "1d");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let live = true;
    const load = () =>
      (kind === "duel"
        ? getJson<{ duels: Duel[] }>("/api/board").then((r) => { if (live) setDuels(r.duels); })
        : getJson<Race>("/api/board?kind=race").then((r) => { if (live) setRace(r); })
      ).catch((e: Error) => { if (live) setErr(e.message); });
    load();
    const id = setInterval(load, 120e3);
    return () => { live = false; clearInterval(id); };
  }, [kind]);

  const duel = kind === "duel" ? duels?.[sel] ?? null : null;
  const duelId = duel?.id;
  useEffect(() => {
    if (!duelId) return;
    let live = true;
    setSeries(null);
    getJson<Series>(`/api/board?pair=${duelId}`).then((s) => { if (live) setSeries(s); }).catch((e: Error) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [duelId]);

  // live tail: CoinGecko WebSocket market caps (via /api/live SSE), appended to the hourly history.
  // Seeded with one REST snapshot; falls back to polling it every 15s if the stream is unavailable.
  const ids = kind === "duel" ? (duel ? `${duel.challenger.id},${duel.leader.id}` : "") : race?.field.map((c) => c.id).join(",") ?? "";
  const [live, setLive] = useState<Live[]>([]);
  useEffect(() => {
    setLive([]);
    if (!ids) return;
    let on = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const add = (caps: Record<string, number>) => setLive((x) => [...x, { t: Date.now(), caps: { ...(x[x.length - 1]?.caps ?? {}), ...caps } }].slice(-2000));
    const poll = () => getJson<Live>(`/api/board?live=${ids}`).then((l) => { if (on) add(l.caps); }).catch(() => {});
    poll();
    const es = new EventSource(`/api/live?ids=${ids}`);
    es.onmessage = (e) => { const t = JSON.parse(e.data) as { i: string; m: number }; if (on) add({ [t.i]: t.m }); };
    es.onerror = () => { if (es.readyState === EventSource.CLOSED && !timer) timer = setInterval(poll, 15e3); };
    return () => { on = false; es.close(); if (timer) clearInterval(timer); };
  }, [ids]);

  const chart = useMemo(() => {
    if (kind === "duel") {
      if (!duel || !series) return null;
      const pts = series.t.map((t, k) => ({ time: t / 1000, value: series.v[k] }));
      for (const l of live) {
        const a = l.caps[duel.challenger.id], b = l.caps[duel.leader.id];
        if (a && b && l.t / 1000 > pts[pts.length - 1].time) pts.push({ time: l.t / 1000, value: a / b });
      }
      return { lines: [pts], now: [pts[pts.length - 1].value] };
    }
    if (!race) return null;
    const lines = race.field.map((c, i) => {
      const pts = race.t.map((t, k) => ({ time: t / 1000, value: race.lines[i][k] }));
      for (const l of live) {
        const cap = l.caps[c.id];
        if (cap && (!pts.length || l.t / 1000 > pts[pts.length - 1].time)) pts.push({ time: l.t / 1000, value: cap / race.base[i] });
      }
      return pts;
    });
    return { lines, now: lines.map((p) => p[p.length - 1]?.value ?? 1) };
  }, [kind, duel, series, race, live]);

  const under = useMemo(() => {
    if (!chart) return null;
    if (kind === "duel") return { S: chart.now[0], vol: hourlyVol(series!.v) };
    const avg = chart.now.reduce((a, b) => a + b, 0) / chart.now.length;
    return { S: chart.now[sel] / avg, vol: hourlyVol(raceIndexSeries(race!, sel)) };
  }, [kind, chart, series, race, sel]);
  const [winLabel, setWinLabel] = useState(LIVE.label);
  // the race window starts at Monday 00:00 UTC, rounded up to the hour so it doesn't change every second
  const raceSecs = race ? Math.max(DAY, Math.ceil((now - race.start) / 36e5) * 3600) : 7 * DAY;
  const windows = kind === "race" ? [...WINDOWS.race, { label: "Race", secs: raceSecs }] : WINDOWS.duel;
  const view = windows.find((w) => w.label === winLabel)?.secs ?? LIVE.secs;

  const sug = under ? suggestedLev(under.vol) : 5;
  const L = lev ?? sug;
  const raceDays = race ? Math.max((race.end - now) / 864e5, 1 / 1440) : 1;
  const days = round === "race" ? raceDays : ROUNDS.find((r) => r.id === round)!.days;
  const stake = Math.max(0, parseFloat(raw) || 0);
  const effSide: Side = kind === "race" ? "long" : side;
  const q = under && stake > 0 ? quote(effSide, under.S, L, days, stake, under.vol) : null;

  // settle this screen's due bets from the latest CoinGecko snapshot
  useEffect(() => {
    for (const b of bets) {
      if (b.kind !== kind || b.settled || b.expiresAt > now) continue;
      const v = currentValue(b, duels, race);
      if (v != null) settle(b.id, v);
      // the pair left the top-100 neighbour list: settle on its latest hourly CoinGecko ratio instead
      else if (b.kind === "duel" && duels && !pending.has(b.id)) {
        pending.add(b.id);
        getJson<Series>(`/api/board?pair=${b.market}`).then((s) => { if (s.v.length) settle(b.id, s.v[s.v.length - 1]); }).catch(() => pending.delete(b.id));
      }
    }
  }, [now, bets, kind, duels, race, settle]);

  const pickName = kind === "duel" ? duel?.challenger.symbol : race?.field[sel]?.symbol;
  const open = () => {
    if (!under || !q || !pickName) return;
    if (stake > balance) { toast("Not enough paper balance", `You have ${usd(balance)}.`, "down"); return; }
    const title = kind === "duel" ? `${duel!.challenger.symbol} vs ${duel!.leader.symbol}` : `${pickName} · ${race!.category} race`;
    place(openBet({ kind, market: kind === "duel" ? duel!.id : race!.category, pick: kind === "duel" ? duel!.challenger.id : race!.field[sel].id, title, side: effSide, lev: L, stake, entry: under.S, days, vol: under.vol }));
    toast("Position opened", `${title} · ${L}x · ${usd(stake)}`);
  };

  const mine = bets.filter((b) => b.kind === kind);
  const liveCap = (c: { id: string; marketCap: number }) => live[live.length - 1]?.caps[c.id] ?? c.marketCap;
  const loading = kind === "duel" ? !duels : !race;
  const sideLabel = (s: Side) => (duel ? (s === "long" ? `${duel.challenger.symbol} overtakes` : `${duel.leader.symbol} holds`) : "");

  return (
    <div className="page">
      <div className="arena">
        <nav className="frame mlist" aria-label={kind === "duel" ? "Duels" : "Race field"}>
          <div className="ml-head"><b>{kind === "duel" ? "Duels" : race ? `${race.category} race` : "Race"}</b><span className="ml-live"><i className="live-dot" />{kind === "duel" ? `${duels?.length ?? 0} live` : race ? `ends in ${countdown(race.end - now)}` : ""}</span></div>
          {kind === "duel" && (duels ?? []).map((d, i) => {
            const g = d.ratio - 1;
            return (
              <button key={d.id} type="button" className="ml-row" aria-pressed={i === sel} onClick={() => { setSel(i); setLev(null); }}>
                <span className="pair-logos"><TokenLogo src={d.challenger.image} size={24} alt="" /><TokenLogo src={d.leader.image} size={24} alt="" /></span>
                <span className="ml-name"><b>{d.challenger.symbol} vs {d.leader.symbol}</b><small>#{d.challenger.rank} vs #{d.leader.rank}</small></span>
                <span className="ml-gap num">{Math.abs(g * 100).toFixed(2)}%</span>
              </button>
            );
          })}
          {kind === "race" && race && standings(race).map(({ i, idx, growth }, k) => (
            <button key={race.field[i].id} type="button" className="ml-row" aria-pressed={i === sel} onClick={() => { setSel(i); setLev(null); }}>
              <span className="ml-rank num">{k + 1}</span>
              <TokenLogo src={race.field[i].image} size={24} alt="" />
              <span className="ml-name"><b><i className="sw" style={{ background: RACE_COLORS[i] }} /> {race.field[i].symbol}</b><small>{pctOf(growth - 1, 1)} this week</small></span>
              <span className={`ml-gap num ${idx >= 1 ? "up" : "down"}`}>{pctOf(idx - 1, 1)}</span>
            </button>
          ))}
          {loading && !err && <div className="empty"><b>Loading…</b></div>}
          {kind === "duel" && duels?.length === 0 && <div className="empty"><b>No close neighbours right now</b></div>}
          <p className="ml-foot">{kind === "duel" ? "Neighbours on the CoinGecko top 100, less than 5% apart." : "Score: growth vs the field average."}</p>
        </nav>
        <div className="col">
          <div className="frame">
            <div className="fh arena-head">
              {kind === "duel" && duel && (
                <>
                  <h1>Will {duel.challenger.symbol} overtake {duel.leader.symbol}?</h1>
                  {(() => {
                    const g = (under?.S ?? duel.ratio) - 1;
                    const ahead = g >= 0;
                    const w = Math.min(50, (Math.abs(g) / 0.01) * 50); // a 1% gap fills half the bar
                    return (
                      <div className="vs">
                        <div className="vs-side">
                          <TokenLogo src={duel.challenger.image} size={36} alt="" />
                          <span><b>{duel.challenger.symbol}</b><small>#{duel.challenger.rank} · {compact(liveCap(duel.challenger))}</small></span>
                        </div>
                        <div className="vs-mid">
                          <span className={`vs-gap ${ahead ? "up" : "down"}`}>{duel.challenger.symbol} {Math.abs(g * 100).toFixed(2)}% {ahead ? "ahead" : "behind"}</span>
                          <span className="vs-bar" aria-hidden="true"><i className={ahead ? "l" : "r"} style={{ width: `${Math.max(2, w)}%` }} /></span>
                          <small>Passed each other {series ? `${crossings(series.v)}×` : "…"} in 30 days</small>
                        </div>
                        <div className="vs-side r">
                          <span><b>{duel.leader.symbol}</b><small>#{duel.leader.rank} · {compact(liveCap(duel.leader))}</small></span>
                          <TokenLogo src={duel.leader.image} size={36} alt="" />
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
              {kind === "race" && race && (
                <>
                  <h1>Which {race.category} coin wins the week?</h1>
                  <p className="arena-sub">Growth since Monday. Beat the other three to win.</p>
                </>
              )}
              {loading && !err && <h1 className="muted">Loading the leaderboard…</h1>}
              {err && <h1 className="down">CoinGecko unavailable</h1>}
            </div>
            <div className="chart-tools arena-tools">
              <span className="arena-cap">{kind === "race" ? "Market cap change since Monday" : duel ? <>Market cap gap · above 0% means {duel.challenger.symbol} is bigger</> : null}</span>
              <Slide className="seg">
                {windows.map((w) => <button key={w.label} type="button" aria-pressed={winLabel === w.label} onClick={() => setWinLabel(w.label)}>{w.label === "Live" && <i className="live-dot" />}{w.label}</button>)}
              </Slide>
            </div>
            {/* race: liveline adds series chips above its canvas, so the race chart leaves 34px for them */}
            <div className="chart-box arena-chart">
              {chart && (
                <div style={{ position: "absolute", inset: kind === "race" ? "0 0 34px 0" : 0 }}>
                  <Liveline
                    theme="dark"
                    color="#3a87fa"
                    data={kind === "duel" ? asPct(chart.lines[0]) : []}
                    value={kind === "duel" ? (chart.now[0] - 1) * 100 : 0}
                    series={kind === "race" ? race!.field.map((c, i) => ({ id: c.id, label: c.symbol, color: RACE_COLORS[i], data: asPct(chart.lines[i]), value: (chart.now[i] - 1) * 100 })) : undefined}
                    window={view}
                    formatTime={(t) => (view <= 3600 ? new Date(t * 1000).toISOString().slice(11, 19) : view <= DAY ? new Date(t * 1000).toISOString().slice(11, 16) : new Date(t * 1000).toUTCString().slice(5, 11))}
                    padding={{ top: 40 }}
                    lerpSpeed={0.8}
                    pulse={false}
                    momentum={false}
                    degen={false}
                    fill={kind === "duel"}
                    badgeTail={false}
                    referenceLine={{ value: 0, label: kind === "duel" ? "Same size" : "Monday" }}
                    formatValue={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`}
                  />
                </div>
              )}
              {!chart && !err && <div className="empty"><b>Loading</b></div>}
            </div>
          </div>

          <div className="frame">
            <div className="fh">
              <Slide className="tabs"><button aria-pressed="true">Positions<span className="n">{mine.length}</span></button></Slide>
              <span className="muted" style={{ fontSize: 14 }}>Paper balance <b className="num">{usd(balance)}</b></span>
            </div>
            {mine.length === 0 ? (
              <div className="empty"><b>No positions yet</b></div>
            ) : (
              <div className="tbl-wrap">
                <table>
                  <thead><tr><th>Market</th><th>Call</th><th className="r">Stake</th><th className="r">Gap at entry</th><th className="r">Gap now</th><th className="r">P&amp;L</th><th className="r">Settles</th></tr></thead>
                  <tbody>
                    {mine.map((b) => {
                      const cur = b.settled?.value ?? currentValue(b, duels, race);
                      const pay = b.settled?.payout ?? (cur != null ? payoutAt(b.side, b.q, b.floor, b.cap, cur) : null);
                      return (
                        <tr key={b.id}>
                          <td><b>{b.title}</b></td>
                          <td>{b.kind === "race" ? "Beats the field" : b.side === "long" ? "Overtakes" : "Holds"} · {b.lev}x</td>
                          <td className="r num">{usd(b.stake)}</td>
                          <td className="r num">{gapPct(b.entry)}</td>
                          <td className="r num">{cur != null ? gapPct(cur) : "…"}</td>
                          <td className={`r num ${pay != null && pay - b.stake >= 0 ? "up" : "down"}`}>{pay != null ? signedUsd(pay - b.stake) : "…"}</td>
                          <td className="r num">{b.settled ? <span className="chip acc">Settled from CoinGecko</span> : countdown(b.expiresAt - now)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <aside className="frame order" aria-label="Open position">
          <DotGlow origin={[1, 0]} reach={0.55} strength={0.6} glow={false} />
          <div className="fh"><h2>Open position</h2><span className="muted" style={{ fontSize: 13 }}>No liquidation</span></div>
          <div className="form">
            {kind === "duel" ? (
              <Slide className="side">
                <button className="l" aria-pressed={side === "long"} onClick={() => setSide("long")}>{duel ? sideLabel("long") : "Overtakes"}</button>
                <button className="s" aria-pressed={side === "short"} onClick={() => setSide("short")}>{duel ? sideLabel("short") : "Holds"}</button>
              </Slide>
            ) : (
              <div className="picks" role="group" aria-label="Your pick">
                {(race?.field ?? []).map((c, i) => (
                  <button key={c.id} type="button" aria-pressed={i === sel} onClick={() => { setSel(i); setLev(null); }}>
                    <i className="sw" style={{ background: RACE_COLORS[i] }} /><TokenLogo src={c.image} size={18} alt="" />{c.symbol}
                  </button>
                ))}
              </div>
            )}

            <div className="field">
              <div className="field-top"><label htmlFor="stake">You pay (max loss)</label><span>Paper balance <span className="num">{usd(balance)}</span></span></div>
              <div className="inp"><input id="stake" inputMode="decimal" autoComplete="off" placeholder="0" value={raw} onChange={(e) => setRaw(e.target.value)} /><span className="unit">USDC</span></div>
              <div className="quick">{QUICK.map((v) => <button key={v} type="button" aria-pressed={stake === v} onClick={() => setRaw(String(v))}>{v}</button>)}</div>
            </div>

            <div className="field">
              <div className="field-top"><span id="lev-label">Leverage</span><span>Suggested {sug}x</span></div>
              <LeverageSlider value={L} min={2} max={10} onChange={setLev} />
            </div>

            <div className="field">
              <div className="field-top"><span>Round</span><span className="num">{new Date(now + days * 864e5).toUTCString().slice(5, 22)} UTC</span></div>
              <Slide className="dur">
                {kind === "duel"
                  ? ROUNDS.map((r) => <button key={r.id} type="button" aria-pressed={round === r.id} onClick={() => setRound(r.id)}>{r.label}</button>)
                  : (<>
                      <button type="button" aria-pressed={round === "race"} onClick={() => setRound("race")}>Race end</button>
                      <button type="button" aria-pressed={round === "5m"} onClick={() => setRound("5m")}>5 min</button>
                    </>)}
              </Slide>
            </div>

            <div className="summary">
              <div><span>Max loss</span><b className="num down">{signedUsd(-stake)}</b></div>
              <div><span>Max profit (capped)</span><b className="num up">{q ? signedUsd(q.maxProfit) : "…"}</b></div>
              {q && under && (() => {
                const move = kind === "duel" ? 0.02 : 0.05;
                const p = payoutAt(effSide, q.q, q.floor, q.cap, under.S * (effSide === "long" ? 1 + move : 1 - move)) - stake;
                const label = kind === "duel" ? (effSide === "long" ? `If ${duel?.challenger.symbol} gains ${move * 100}% on ${duel?.leader.symbol}` : `If ${duel?.leader.symbol} pulls ${move * 100}% further ahead`) : `If ${pickName} gains another ${move * 100}% on the field`;
                return <div><span>{label}</span><b className={`num ${p >= 0 ? "up" : "down"}`}>{signedUsd(p)}</b></div>;
              })()}
              {q && <div><span>{kind === "duel" ? `$0 if ${duel?.challenger.symbol} ends` : `$0 if ${pickName} ends`}</span><b className="num">{Math.abs((q.floor - 1) * 100).toFixed(1)}% {q.floor >= 1 ? "ahead" : "behind"}{kind === "race" ? " the field" : ""}</b></div>}
            </div>

            <button className="cta" type="button" disabled={!q || stake <= 0} onClick={open}>
              {!under ? "Loading market…" : stake <= 0 ? "Enter an amount" : kind === "duel" ? `Bet ${sideLabel(effSide)}` : `Back ${pickName}`}
            </button>
            <small className="muted">Paper mode · Data by CoinGecko</small>
          </div>
        </aside>
      </div>
    </div>
  );
}

const asPct = (pts: { time: number; value: number }[]) => pts.map((p) => ({ time: p.time, value: (p.value - 1) * 100 }));

function crossings(v: number[]) {
  let n = 0;
  for (let i = 1; i < v.length; i++) if ((v[i] >= 1) !== (v[i - 1] >= 1)) n++;
  return n;
}

function standings(r: Race) {
  const idx = raceIndex(r);
  return r.field.map((_, i) => ({ i, idx: idx[i], growth: r.lines[i][r.lines[i].length - 1] ?? 1 })).sort((a, b) => b.idx - a.idx);
}

function currentValue(b: Bet, duels: Duel[] | null, race: Race | null): number | null {
  if (b.kind === "duel") return duels?.find((d) => d.id === b.market)?.ratio ?? null;
  if (!race || race.category !== b.market) return null;
  const i = race.field.findIndex((c) => c.id === b.pick);
  return i < 0 ? null : raceIndex(race)[i];
}
