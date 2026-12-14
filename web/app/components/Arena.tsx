// Duels and Races share one screen: a CoinGecko-backed underlying (market-cap ratio, or race index), its live
// chart, and a ticket for a capped position (no liquidation before the round ends).
import { useEffect, useMemo, useState } from "react";
import { betPayout, currentValue, getJson, hourlyVol, raceIndex, ROUNDS, suggestedLev, type Duel, type Live, type Race, type RoundId, type Series } from "~/lib/board";
import { MAX_MULT, netOf, type Side } from "~/lib/pricing";
import { compactUsd, countdown, signedPct, signedUsd, usd } from "~/lib/format";
import { openDuelIds, useAutoSettle, useBetCaps, useBets } from "~/lib/useBets";
import { useBook } from "~/lib/useBook";
import { LiveChart, type Line } from "./LiveChart";
import { SplashBar } from "./SplashBar";

const DAY = 86400;
const LIVE = { label: "Live", secs: 3600 };
const DUEL_WINDOWS = [LIVE, { label: "1D", secs: DAY }, { label: "7D", secs: 7 * DAY }, { label: "30D", secs: 30 * DAY }];
const STAKES = [10, 50, 100, 250];
const OTHER_LINES = ["#ffffff", "#9aa3b5", "#5c6577"];
const pct = (v: number) => (v >= 0 ? "+" : "") + v.toFixed(2) + "%";

export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** CoinGecko WebSocket market caps (via the /api/live SSE relay), seeded with one REST snapshot; polls if the stream is down. */
function useLiveCaps(ids: string) {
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
  return live;
}

function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

export function Arena(props: { kind: "duel"; initial: Duel[] } | { kind: "race"; initial: Race }) {
  const { kind } = props;
  const { balance, bets, place, faucet, mode, sol } = useBook();
  const paper = useBets();
  const [busy, setBusy] = useState(false);
  const [txErr, setTxErr] = useState<string | null>(null);
  const now = useNow();
  const mounted = useMounted();
  const [duels, setDuels] = useState<Duel[] | null>(kind === "duel" ? props.initial : null);
  const [race, setRace] = useState<Race | null>(kind === "race" ? props.initial : null);
  const [err, setErr] = useState<string | null>(null);

  // refresh every 2 minutes; duels with an open position stay listed (keep) even after they stop being neighbours
  const keep = openDuelIds(bets);
  useEffect(() => {
    let on = true;
    const load = () =>
      (kind === "duel"
        ? getJson<{ duels: Duel[] }>(`/api/board${keep ? `?keep=${keep}` : ""}`).then((r) => { if (on) setDuels(r.duels); })
        : getJson<Race>("/api/board?kind=race").then((r) => { if (on) setRace(r); })
      ).catch((e: Error) => { if (on) setErr(e.message); });
    if (keep) load();
    const id = setInterval(load, 120e3);
    return () => { on = false; clearInterval(id); };
  }, [kind, keep]);

  // duel picked by id, so a reordered list never swaps the market under the user
  const [pickedDuel, setPickedDuel] = useState<string | null>(null);
  const duel = kind === "duel" ? duels?.find((d) => d.id === pickedDuel) ?? duels?.[0] ?? null : null;
  const [series, setSeries] = useState<Series | null>(null);
  useEffect(() => {
    if (!duel) return;
    let on = true;
    setSeries(null);
    getJson<Series>(`/api/board?pair=${duel.id}`).then((s) => { if (on) setSeries(s); }).catch((e: Error) => { if (on) setErr(e.message); });
    return () => { on = false; };
  }, [duel?.id]);

  const ids = kind === "duel" ? (duel ? `${duel.challenger.id},${duel.leader.id}` : "") : race?.field.map((c) => c.id).join(",") ?? "";
  const live = useLiveCaps(ids);

  // chart lines: duel gap (%), or each racer's growth vs the pod average (%), history + live tail
  const lines = useMemo(() => {
    if (kind === "duel") {
      if (!duel || !series?.t.length) return null;
      const pts = series.t.map((t, k) => ({ time: t / 1000, value: series.v[k] }));
      for (const l of live) {
        const a = l.caps[duel.challenger.id], b = l.caps[duel.leader.id];
        if (a && b && l.t / 1000 > pts[pts.length - 1].time) pts.push({ time: l.t / 1000, value: a / b });
      }
      return [pts.map((p) => ({ time: p.time, value: (p.value - 1) * 100 }))];
    }
    if (!race?.t.length) return null;
    const t = race.t.map((x) => x / 1000);
    const growth = race.field.map((_, i) => [...race.lines[i]]);
    for (const l of live) {
      if (l.t / 1000 <= t[t.length - 1] || !race.field.every((c) => l.caps[c.id])) continue;
      t.push(l.t / 1000);
      race.field.forEach((c, i) => growth[i].push(l.caps[c.id] / race.base[i]));
    }
    return race.field.map((_, i) => t.map((time, k) => {
      const avg = growth.reduce((a, g) => a + g[k], 0) / growth.length;
      return { time, value: (growth[i][k] / avg - 1) * 100 };
    }));
  }, [kind, duel, series, race, live]);

  const [sel, setSel] = useState(0);
  const [side, setSide] = useState<Side>("long");
  const [raw, setRaw] = useState("100");
  const [lev, setLev] = useState<number | null>(null);
  const [round, setRound] = useState<RoundId | "race">(kind === "race" ? "race" : "1d");
  const [win, setWin] = useState(LIVE.label);

  // the underlying the ticket prices: ratio for duels, race index for races (1 = keeping pace)
  const under = useMemo(() => {
    if (!lines) return null;
    if (kind === "duel") return { S: 1 + lines[0][lines[0].length - 1].value / 100, vol: hourlyVol(series!.v) };
    const idxSeries = race!.t.map((_, k) => raceIndex(race!, k)[sel]);
    return { S: 1 + lines[sel][lines[sel].length - 1].value / 100, vol: hourlyVol(idxSeries) };
  }, [kind, lines, series, race, sel]);

  const sug = under ? suggestedLev(under.vol) : 5;
  const L = lev ?? sug;
  const raceDays = race ? Math.max((race.end - now) / 864e5, 1 / 1440) : 1;
  const days = round === "race" ? raceDays : ROUNDS.find((r) => r.id === round)!.days;
  const stake = Math.max(0, parseFloat(raw) || 0);
  const net = netOf(stake);
  const ready = Boolean(under && stake > 0);

  // practice bets settle here from CoinGecko; on-chain ones are settled by the keeper
  const caps = useBetCaps(paper.bets);
  useAutoSettle(paper.bets, duels, race, now, caps);

  const pick = kind === "duel" ? duel?.challenger : race?.field[sel];
  const sideName = (s: Side) =>
    kind === "duel" ? (s === "long" ? `${duel?.challenger.symbol ?? "…"} passes` : `${duel?.leader.symbol ?? "…"} holds`) : s === "long" ? "Beats the pack" : "Falls behind";
  const helper = kind === "duel"
    ? side === "long" ? `You win if ${duel?.challenger.symbol} gains on ${duel?.leader.symbol}.` : `You win if ${duel?.leader.symbol} gains on ${duel?.challenger.symbol}.`
    : `You win if ${pick?.symbol} grows ${side === "long" ? "faster" : "slower"} than the other 3.`;

  const dive = async () => {
    if (!under || !ready || !pick) return;
    const title = kind === "duel" ? `${sideName(side)} · ${duel!.challenger.symbol} vs ${duel!.leader.symbol}` : `${pick.symbol} ${side === "long" ? "beats the pack" : "falls behind"}`;
    // a race round "ends with the race" a minute early, so the keeper's last value of the week settles it
    const d = kind === "race" && round === "race" ? Math.max(days - 120 / 86400, 5 / 1440) : days;
    setBusy(true);
    setTxErr(null);
    try {
      await place({ kind, market: kind === "duel" ? duel!.id : race!.category, pick: pick.id, title, side, lev: L, stake, entry: under.S, days: d, raceStart: race?.start });
    } catch (e) {
      setTxErr(txMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const getUsd = async () => {
    setBusy(true);
    setTxErr(null);
    try { await faucet(); } catch (e) { setTxErr(txMessage(e)); } finally { setBusy(false); }
  };

  const windows = kind === "duel" ? DUEL_WINDOWS : [LIVE, { label: "1D", secs: DAY }, { label: "Race", secs: race ? Math.max(DAY, Math.ceil((now - race.start) / 36e5) * 3600) : 7 * DAY }];
  const view = windows.find((w) => w.label === win)?.secs ?? LIVE.secs;
  const fmtTime = (t: number) => (view <= 3600 ? new Date(t * 1000).toISOString().slice(11, 19) : view <= DAY ? new Date(t * 1000).toISOString().slice(11, 16) : new Date(t * 1000).toUTCString().slice(5, 11));

  // racers ordered by the latest value, for ranks and the leader's orca
  const standings = lines && kind === "race" ? lines.map((l, i) => ({ i, v: l[l.length - 1].value })).sort((a, b) => b.v - a.v) : [];
  const rankOf = (i: number) => standings.findIndex((s) => s.i === i) + 1;
  const chartLines: Line[] = !lines ? [] : kind === "duel"
    ? [{ id: duel!.challenger.symbol, icon: duel!.challenger.image, color: "#3a87fa", data: lines[0], value: lines[0][lines[0].length - 1].value }]
    : race!.field.map((c, i) => ({ id: c.symbol, icon: c.image, color: i === sel ? "#3a87fa" : OTHER_LINES[race!.field.filter((_, j) => j !== sel).indexOf(c)], data: lines[i], value: lines[i][lines[i].length - 1].value }));
  const fx = { degen: { scale: 1.3, downMomentum: true }, momentum: true, pulse: true, fill: kind === "duel" };

  const chartTools = (
    <div className="chart-tools">
      <div className="seg" role="group" aria-label="Chart window">
        {windows.map((w) => (
          <button key={w.label} type="button" aria-pressed={win === w.label} onClick={() => setWin(w.label)}>{w.label}</button>
        ))}
      </div>
    </div>
  );

  const chart = (
    <div className={`chart-box ${kind}`}>
      {mounted && lines ? (
        <LiveChart
          lines={chartLines}
          theme="dark"
          window={view}
          formatValue={pct}
          formatTime={fmtTime}
          padding={{ top: kind === "duel" ? 30 : 16, right: kind === "duel" ? 80 : 110 }}
          lerpSpeed={0.6}
          badgeTail={false}
          grid={false}
          referenceLine={{ value: 0, label: kind === "duel" ? `${duel?.leader.symbol}'s spot` : "Pod average" }}
          {...fx}
        />
      ) : (
        <div className="empty">{err ? "CoinGecko is unavailable right now" : "Loading the leaderboard…"}</div>
      )}
    </div>
  );

  const gap = under ? under.S - 1 : duel ? duel.ratio - 1 : 0;
  const lastCap = (c: { id: string; marketCap: number }) => live[live.length - 1]?.caps[c.id] ?? c.marketCap;

  return (
    <main className={`page arena ${kind}`}>
      {kind === "duel" && (
        <nav className="card mlist" aria-label="Duels">
          <div className="ml-head"><b>Close calls</b><span className="muted">{duels?.length ?? 0} live</span></div>
          {(duels ?? []).map((d) => {
            const g = (d.id === duel?.id && under ? under.S - 1 : d.ratio - 1) * 100;
            return (
              <button key={d.id} type="button" className="ml-row press" aria-pressed={d.id === duel?.id} onClick={() => { setPickedDuel(d.id); setLev(null); }}>
                <span className="pair"><img src={d.challenger.image} alt="" /><img src={d.leader.image} alt="" /></span>
                <span className="ml-name"><b>{d.challenger.symbol} vs {d.leader.symbol}</b><small>#{d.challenger.rank} · #{d.leader.rank}{keep.split(",").includes(d.id) && <em>yours</em>}</small></span>
                <span className={`ml-gap ${g >= 0 ? "up" : ""}`}>{g >= 0 ? "+" : ""}{Math.abs(g).toFixed(2)}%<small>{g >= 0 ? "ahead" : "to go"}</small></span>
              </button>
            );
          })}
          {duels?.length === 0 && <p className="muted">No close neighbours right now.</p>}
          <svg className="ml-wave" viewBox="0 0 240 30" aria-hidden="true"><path d="M0 18 Q30 4 60 18 T120 18 T180 18 T240 18" /></svg>
          <p className="ml-foot">Neighbours on the CoinGecko top 100, less than 5% apart.</p>
        </nav>
      )}

      <div className="col">
        <section className="card chartcard">
          {kind === "duel" ? (
            duel && (
              <>
                <div className="chart-head">
                  <h1>{gap < 0 ? <>Can <span className="patch">{duel.challenger.symbol}</span> pass {duel.leader.symbol}?</> : <><span className="patch">{duel.challenger.symbol}</span> passed {duel.leader.symbol}!</>}</h1>
                  <span className="chip">Passed each other {series ? crossings(series.v) : "…"}× in 30 days</span>
                </div>
                <div className="faceoff">
                  <div className="fo-coin">
                    <img src={duel.challenger.image} alt="" />
                    <span><b>{duel.challenger.symbol}</b><small>#{duel.challenger.rank} · {compactUsd(lastCap(duel.challenger))}</small></span>
                  </div>
                  <div className="fo-mid">
                    <span className={`fo-gap ${gap >= 0 ? "up" : ""}`}>{Math.abs(gap * 100).toFixed(2)}%<small>{gap < 0 ? "to go" : "ahead"}</small></span>
                    <span className="track" aria-hidden="true">
                      <span className="track-fill" style={{ width: `${trackFill(gap)}%` }} />
                      <img className="track-coin" style={{ left: `${trackFill(gap)}%` }} src={duel.challenger.image} alt="" />
                    </span>
                  </div>
                  <div className="fo-coin r">
                    <span><b>{duel.leader.symbol}</b><small>#{duel.leader.rank} · {compactUsd(lastCap(duel.leader))}</small></span>
                    <img src={duel.leader.image} alt="" />
                  </div>
                </div>
              </>
            )
          ) : (
            <div className="chart-head">
              <div>
                <h1>Meme Pod Race</h1>
                <p className="muted">Top 4 {race?.category ?? ""} coins on CoinGecko. Fastest grower this week wins.</p>
              </div>
              {race && <span className="chip">Ends in {countdown(race.end - now)}</span>}
            </div>
          )}
          {chartTools}
          {chart}
          {kind === "race" && race && lines && (
            <div className="legend">
              {race.field.map((c, i) => {
                const v = lines[i][lines[i].length - 1].value;
                const r = rankOf(i);
                return (
                  <button key={c.id} type="button" className="press" aria-pressed={i === sel} onClick={() => { setSel(i); setLev(null); }}>
                    <span className={`rank ${r === 1 ? "first" : ""}`}>{r}</span>
                    <img src={c.image} alt="" />
                    <b>{c.symbol}</b>
                    <span className={v >= 0 ? "up" : "down"}>{signedPct(v, 1)}</span>
                  </button>
                );
              })}
            </div>
          )}
          <p className="note">{kind === "duel" ? `Market-cap gap. Above 0% means ${duel?.challenger.symbol ?? "the challenger"} is bigger.` : "Market-cap growth vs the pod average since Monday 00:00 UTC."} Live from CoinGecko.</p>
        </section>

        <Positions kind={kind} duels={duels} race={race} caps={caps} now={now} />
      </div>

      <aside className="card ticket" aria-label="Place a bet">
        <h2>{kind === "duel" ? "Your call" : "Pick your swimmer"}</h2>
        {kind === "race" ? (
          <>
            <div className="picks">
              {(race?.field ?? []).map((c, i) => (
                <button key={c.id} type="button" className="press" aria-pressed={i === sel} onClick={() => { setSel(i); setLev(null); }}>
                  <img src={c.image} alt="" />{c.symbol}
                </button>
              ))}
            </div>
            <div className="toggle" role="group" aria-label="Your call">
              <button type="button" aria-pressed={side === "long"} onClick={() => setSide("long")}>Beats the pack</button>
              <button type="button" aria-pressed={side === "short"} onClick={() => setSide("short")}>Falls behind</button>
            </div>
          </>
        ) : (
          <div className="sides">
            <button type="button" className="press" aria-pressed={side === "long"} onClick={() => setSide("long")}>{duel && <img src={duel.challenger.image} alt="" />}{sideName("long")}</button>
            <button type="button" className="press" aria-pressed={side === "short"} onClick={() => setSide("short")}>{duel && <img src={duel.leader.image} alt="" />}{sideName("short")}</button>
          </div>
        )}
        <p className="helper">{pick ? helper : " "}</p>

        <div className="field">
          <div className="field-top"><label htmlFor="stake">Stake</label><span>Balance {usd(balance)}</span></div>
          <div className="stakes">
            {STAKES.map((v) => <button key={v} type="button" className="press" aria-pressed={stake === v} onClick={() => setRaw(String(v))}>${v}</button>)}
          </div>
          <input id="stake" className="stake-input" inputMode="decimal" autoComplete="off" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^0-9.]/g, ""))} />
        </div>

        <div className="field">
          <div className="field-top"><span>Splash <b>{L}x</b></span><span>Suggested {sug}x</span></div>
          <SplashBar value={L} onChange={setLev} />
        </div>

        <div className="field">
          <div className="field-top"><span>Round</span><span>{kind === "race" && round === "race" ? "Ends with the race" : `Ends in ${ROUNDS.find((r) => r.id === round)?.label}`}</span></div>
          <div className="toggle">
            {kind === "duel"
              ? ROUNDS.map((r) => <button key={r.id} type="button" aria-pressed={round === r.id} onClick={() => setRound(r.id)}>{r.label}</button>)
              : (<>
                  <button type="button" aria-pressed={round === "race"} onClick={() => setRound("race")}>Race end</button>
                  <button type="button" aria-pressed={round === "5m"} onClick={() => setRound("5m")}>5 min</button>
                </>)}
          </div>
        </div>

        <div className="outcome">
          <span>Lose max<b className="down">{usd(stake, 0)}</b></span>
          <span>Win up to<b className="up">{ready ? usd(net * MAX_MULT - stake, 0) : "…"}</b></span>
        </div>
        <p className="helper">{ready ? `Each 1% move ≈ ${usd(net * L * 0.01)}. No liquidation before the round ends.` : " "}</p>

        {mode === "chain" && balance < 1 ? (
          <button type="button" className="dive press" disabled={busy} onClick={getUsd}>{busy ? "Minting…" : "Get 1,000 test USD"}</button>
        ) : (
          <button type="button" className="dive press" disabled={!ready || busy || stake > balance} onClick={dive}>
            {!under ? "Loading…" : busy ? "Confirm in wallet…" : stake > balance ? "Not enough balance" : stake <= 0 ? "Enter a stake" : "Dive in"}
          </button>
        )}
        {txErr && <p className="tx-err" role="alert">{txErr}</p>}
        <p className="mode-note">
          {mode === "chain"
            ? sol < 0.01 ? <>You need a little devnet SOL for fees: <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a></> : "On Solana devnet with test USD. Settled by the keeper from CoinGecko."
            : "Practice mode. Connect a wallet to play on Solana devnet."}
        </p>
        <CoinGeckoBadge />
      </aside>
    </main>
  );
}

// how far the challenger has come: empty at a 2% gap, full (the leader's spot) once it is as big or bigger
const trackFill = (g: number) => (g >= 0 ? 100 : Math.max(4, (1 + g / 0.02) * 100));

function crossings(v: number[]) {
  let n = 0;
  for (let i = 1; i < v.length; i++) if ((v[i] >= 1) !== (v[i - 1] >= 1)) n++;
  return n;
}

function txMessage(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  if (/rejected|denied|cancel/i.test(m)) return "Cancelled in the wallet.";
  if (/StaleMarket/.test(m)) return "This market's on-chain value is catching up. Try again in a minute.";
  if (/VaultFull/.test(m)) return "The vault can't cover this payout right now. Try a smaller stake.";
  if (/insufficient|0x1\b/i.test(m)) return "Not enough devnet SOL or test USD.";
  return m.length > 140 ? m.slice(0, 140) + "…" : m;
}

export function CoinGeckoBadge() {
  return (
    <a className="cg-badge" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
      <img src="/coingecko.svg" alt="" width={18} height={18} />
      Data by CoinGecko
    </a>
  );
}

/** Open and settled positions, valued from the latest CoinGecko data. */
export function Positions({ kind, duels, race, caps, now }: { kind?: "duel" | "race"; duels: Duel[] | null; race: Race | null; caps: Record<string, number>; now: number }) {
  const { bets } = useBook();
  const mine = kind ? bets.filter((b) => b.kind === kind) : bets;
  return (
    <section className="card pod">
      <h2>My pod</h2>
      {mine.length === 0 ? (
        <p className="muted">No bets yet. Pick a side and dive in.</p>
      ) : (
        <div className="pod-list">
          {mine.map((b) => {
            const cur = b.settled?.value ?? currentValue(b, duels, race, caps);
            const pay = b.settled?.payout ?? (cur != null ? betPayout(b, cur) : null);
            const pnl = pay != null ? pay - b.stake : null;
            return (
              <div key={b.id} className={`pod-row ${b.settled && pnl != null && pnl >= 0 ? "won" : ""}`}>
                <b>{b.title}</b>
                <span className="muted">${b.stake} · {b.lev}x</span>
                <span className="muted when">{b.settled ? (pnl != null && pnl >= 0 ? "Won" : "Lost") : b.expiresAt <= now ? "Settling…" : `${countdown(b.expiresAt - now)} left`}</span>
                <span className={`pnl ${pnl == null || pnl === 0 ? "" : pnl > 0 ? "up" : "down"}`}>{pnl != null ? signedUsd(pnl) : "…"}</span>
                {b.settled && pnl != null && pnl >= 0 && <span className="stamp sm" aria-hidden="true">勝</span>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
