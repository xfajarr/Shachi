// Duels and Races share one screen: a CoinGecko-backed underlying (market-cap ratio, or race index), its live
// chart, and a ticket for a capped position (no liquidation before the round ends).
import { useEffect, useMemo, useRef, useState } from "react";
import { betPayout, currentValue, getJson, hourlyVol, raceIndex, ROUNDS, suggestedLev, type BoardCoin, type Duel, type Live, type Race, type RoundId, type Series } from "~/lib/board";
import { FEE, MAX_MULT, netOf, type Side } from "~/lib/pricing";
import { compactUsd, countdown, signedPct, signedUsd, usd } from "~/lib/format";
import { openDuelIds, useAutoSettle, useBetCaps, useBets } from "~/lib/useBets";
import { useBook } from "~/lib/useBook";
import { LiveChart, type Line } from "./LiveChart";
import { SplashBar } from "./SplashBar";
import { DOWN, Pixel, UP } from "./Pixel";

const DAY = 86400;
const LIVE = { label: "Live", secs: 3600 };
const DUEL_WINDOWS = [LIVE, { label: "1D", secs: DAY }, { label: "7D", secs: 7 * DAY }, { label: "30D", secs: 30 * DAY }];
const STAKES = [10, 50, 100, 250];
const ACCENT = "#6b9bff";
// one colour per racer, shared by its podium pillar, chart line and ticket pick
const RACE_COLORS = ["#4ade80", "#fb923c", "#f472b6", "#facc15"];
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

export function Arena(props: { kind: "duel"; initial: Duel[] | null } | { kind: "race"; initial: Race | null }) {
  const { kind } = props;
  const { balance, bets, place, faucet, mode, sol } = useBook();
  const paper = useBets();
  const [busy, setBusy] = useState(false);
  const [txErr, setTxErr] = useState<string | null>(null);
  const now = useNow();
  const mounted = useMounted();
  const [duels, setDuels] = useState<Duel[] | null>(kind === "duel" ? props.initial : null);
  const [race, setRace] = useState<Race | null>(kind === "race" ? props.initial : null);
  const [err, setErr] = useState<string | null>(props.initial == null ? "CoinGecko is unavailable" : null);

  // refresh every 2 minutes; duels with an open position stay listed (keep) even after they stop being neighbours.
  // While the board is missing (CoinGecko down or rate-limited), retry every 20 seconds instead.
  const keep = openDuelIds(bets);
  const missing = kind === "duel" ? duels == null : race == null;
  useEffect(() => {
    let on = true;
    const load = () =>
      (kind === "duel"
        ? getJson<{ duels: Duel[] }>(`/api/board${keep ? `?keep=${keep}` : ""}`).then((r) => { if (on) { setDuels(r.duels); setErr(null); } })
        : getJson<Race>("/api/board?kind=race").then((r) => { if (on) { setRace(r); setErr(null); } })
      ).catch((e: Error) => { if (on) setErr(e.message); });
    if (keep || missing) load();
    const id = setInterval(load, missing ? 20e3 : 120e3);
    return () => { on = false; clearInterval(id); };
  }, [kind, keep, missing]);

  // duel picked by id, so a reordered list never swaps the market under the user
  const [pickedDuel, setPickedDuel] = useState<string | null>(null);
  const duel = kind === "duel" ? duels?.find((d) => d.id === pickedDuel) ?? duels?.[0] ?? null : null;
  const [series, setSeries] = useState<Series | null>(null);
  useEffect(() => {
    if (!duel) return;
    let on = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    setSeries(null);
    const load = () =>
      getJson<Series>(`/api/board?pair=${duel.id}`)
        .then((s) => { if (on) { setSeries(s); setErr(null); } })
        .catch((e: Error) => { if (on) { setErr(e.message); retry = setTimeout(load, 20e3); } });
    load();
    return () => { on = false; clearTimeout(retry); };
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
  // open on history (the live window starts empty and fills as CoinGecko ticks arrive)
  const [win, setWin] = useState(kind === "duel" ? "1D" : "Race");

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
  // where the payout gets the stake back: net x (1 + lev x move) = stake, so move = (1 / (1 - fee) - 1) / lev
  const beMove = (1 / (1 - FEE) - 1) / L;
  const breakEven = under ? (under.S * (1 + (side === "long" ? beMove : -beMove)) - 1) * 100 : null;

  // practice bets settle here from CoinGecko; on-chain ones are settled by the keeper
  const caps = useBetCaps(paper.bets);
  useAutoSettle(paper.bets, duels, race, now, caps);

  const pick = kind === "duel" ? duel?.challenger : race?.field[sel];
  // Payout follows the change in the gap, not the pass itself, so the duel sides are named from the chaser:
  // "closes in" earns as the gap shrinks even without a pass; "falls back" earns as it widens.
  const sideTip = (s: Side) => kind === "duel"
    ? s === "long" ? `Earns as ${duel?.challenger.symbol} gains on ${duel?.leader.symbol}, even without a pass` : `Earns as ${duel?.challenger.symbol} drops further behind ${duel?.leader.symbol}`
    : `Earns if ${pick?.symbol} grows ${s === "long" ? "faster" : "slower"} than the other 3`;

  const dive = async () => {
    if (!under || !ready || !pick) return;
    const title = kind === "duel"
      ? `${duel!.challenger.symbol} ${side === "long" ? "closes in on" : "falls back from"} ${duel!.leader.symbol}`
      : `${pick.symbol} ${side === "long" ? "pulls ahead" : "falls behind"}`;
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

  // racers ordered by the latest value: the podium stands them left to right, leader first
  const pickGrowth = kind === "race" ? lines?.[sel]?.at(-1)?.value ?? null : null;
  const standings = lines && kind === "race" ? lines.map((l, i) => ({ i, v: l[l.length - 1].value })).sort((a, b) => b.v - a.v) : [];
  const chartLines: Line[] = !lines ? [] : kind === "duel"
    ? [{ id: duel!.challenger.symbol, icon: duel!.challenger.image, color: ACCENT, data: lines[0], value: lines[0][lines[0].length - 1].value }]
    : race!.field.map((c, i) => ({ id: c.symbol, icon: c.image, color: RACE_COLORS[i % RACE_COLORS.length], data: lines[i], value: lines[i][lines[i].length - 1].value }));
  const fx = { degen: { scale: 1.3, downMomentum: true }, momentum: true, pulse: true, fill: kind === "duel" };

  const gap = under ? under.S - 1 : duel ? duel.ratio - 1 : 0;
  const lastCap = (c: { id: string; marketCap: number }) => live[live.length - 1]?.caps[c.id] ?? c.marketCap;
  const busyMsg = err ? "CoinGecko is busy. Retrying…" : "Loading the leaderboard…";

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
          referenceLine={{ value: 0, label: kind === "duel" ? `${duel?.leader.symbol}'s spot` : "Pack average" }}
          {...fx}
        />
      ) : (
        <div className="empty">{busyMsg}</div>
      )}
    </div>
  );

  // the duel list and the ticket fill the screen below their top edge (the ticket's CTA stays in view)
  const listRef = useFitHeight<HTMLElement>();
  const ticketRef = useFitHeight<HTMLElement>();

  return (
    <main className={`page arena ${kind}`}>
      {kind === "duel" && (
        <nav ref={listRef} className="panel mlist" aria-label="Duels">
          <div className="panel-head"><h2>Close calls</h2><span className="count">{duels?.length ?? 0}</span></div>
          <div className="ml-rows">
            {(duels ?? []).map((d) => {
              const g = (d.id === duel?.id && under ? under.S - 1 : d.ratio - 1) * 100;
              return (
                <button key={d.id} type="button" className="ml-row" aria-pressed={d.id === duel?.id} onClick={() => { setPickedDuel(d.id); setLev(null); }}>
                  <span className="pair"><img src={d.challenger.image} alt="" /><img src={d.leader.image} alt="" /></span>
                  <span className="ml-name">
                    <b>{d.challenger.symbol} <span className="vs">vs</span> {d.leader.symbol}</b>
                    <small>#{d.challenger.rank} chasing #{d.leader.rank}{keep.split(",").includes(d.id) && <em>Yours</em>}</small>
                  </span>
                  <span className="ml-gap">
                    <b className={g >= 0 ? "up" : ""}>{Math.abs(g).toFixed(2)}%</b>
                    <Cells n={5} lit={Math.round((trackFill(g / 100) / 100) * 5)} />
                  </span>
                </button>
              );
            })}
            {duels?.length === 0 && <p className="muted">No close neighbours right now.</p>}
            {duels == null && <p className="muted">{busyMsg}</p>}
          </div>
        </nav>
      )}

      <div className="col">
        {kind === "duel" ? (
          duel && (
            <section className="panel duel-head">
              <h1 className="sr-only">{duel.challenger.symbol} vs {duel.leader.symbol}</h1>
              <div className="faceoff">
                <VsSide coin={duel.challenger} cap={lastCap(duel.challenger)} role="Chaser" />
                <div className="vs-mid">
                  <span className="vs-badge">VS</span>
                  <b>{Math.abs(gap * 100).toFixed(2)}%</b>
                  <span className={`tag ${gap >= 0 ? "up" : "blue"}`}>{gap < 0 ? "to pass" : "ahead"}</span>
                </div>
                <VsSide coin={duel.leader} cap={lastCap(duel.leader)} role="Leader" right />
              </div>
              <div className="closeness">
                <Cells n={32} lit={Math.round((trackFill(gap) / 100) * 32)} />
                <span><small>2% behind</small><small>Passed {series ? crossings(series.v) : "…"}x in 30 days</small><small>{duel.leader.symbol}'s spot</small></span>
              </div>
            </section>
          )
        ) : (
          <section className="panel podium">
            <div className="podium-head">
              <div>
                <h1>Meme pod race</h1>
                <p className="sub">Fastest grower since Monday wins.</p>
              </div>
              {race && <span className="tag mono">Ends in {countdown(race.end - now)}</span>}
            </div>
            <div className="stage">
              {race && lines ? standings.map(({ i, v }, k) => {
                const c = race.field[i];
                const vals = standings.map((s) => s.v);
                const lo = Math.min(...vals), hi = Math.max(...vals);
                const h = 0.22 + ((v - lo) / (hi - lo || 1)) * 0.78;
                return (
                  <button key={c.id} type="button" className="pillar" aria-pressed={i === sel} aria-label={`${c.symbol}, rank ${k + 1}, ${signedPct(v, 1)} vs the pack`}
                    style={{ "--c": RACE_COLORS[i % RACE_COLORS.length], "--h": h.toFixed(3) } as React.CSSProperties}
                    onClick={() => { setSel(i); setLev(null); }}>
                    <span className="pl-top">
                      <span className={`tag ${v >= 0 ? "up" : "down"}`}>{signedPct(v, 1)}</span>
                      <img className="coin" src={bigImg(c.image)} alt="" />
                    </span>
                    <span className="pl-col" />
                    <span className="pl-name"><i>{String(k + 1).padStart(2, "0")}</i>{c.symbol}</span>
                    <small>{compactUsd(lastCap(c))}</small>
                  </button>
                );
              }) : <div className="empty">{busyMsg}</div>}
            </div>
          </section>
        )}

        <section className="panel chartcard">
          <div className="panel-head">
            <h2>{kind === "duel" ? `Gap to ${duel?.leader.symbol ?? "the leader"}` : "Growth vs the pack"}</h2>
            <div className="seg" role="group" aria-label="Chart window">
              {windows.map((w) => (
                <button key={w.label} type="button" aria-pressed={win === w.label} onClick={() => setWin(w.label)}>{w.label}</button>
              ))}
            </div>
          </div>
          {chart}
        </section>
      </div>

      <div className="pos">
        <Positions kind={kind} duels={duels} race={race} caps={caps} now={now} />
      </div>

      <aside ref={ticketRef} className="panel ticket" aria-label="Place a bet">
        <div className="panel-head"><h2>New bet</h2>{under && <span className="live-dot">Live</span>}</div>
        <div className="tk-body">
          {kind === "race" && (
            <div className="field">
              <div className="field-top"><span>Coin</span>{pickGrowth != null && <span className={`mono ${pickGrowth >= 0 ? "up" : "down"}`}>{signedPct(pickGrowth, 1)} vs pack</span>}</div>
              <div className="picks" role="group" aria-label="Coin">
                {(race?.field ?? []).map((c, i) => (
                  <button key={c.id} type="button" aria-pressed={i === sel} style={{ "--c": RACE_COLORS[i % RACE_COLORS.length] } as React.CSSProperties} onClick={() => { setSel(i); setLev(null); }}>
                    <img src={c.image} alt="" />{c.symbol}<i className="swatch" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="field">
            <div className="field-top"><span>Call</span>{pick && <span>{kind === "duel" ? `${duel!.challenger.symbol} vs ${duel!.leader.symbol}` : `${pick.symbol} vs the pack`}</span>}</div>
            <div className="sides" role="group" aria-label="Call">
              {(["long", "short"] as const).map((s) => (
                <button key={s} type="button" className={`side ${s}`} aria-pressed={side === s} title={pick ? sideTip(s) : undefined} onClick={() => setSide(s)}>
                  <Pixel art={s === "long" ? UP : DOWN} size={2} />
                  <b>{sideLabel(kind, s)}</b>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <div className="field-top"><label htmlFor="stake">Stake</label><span>Balance <b>{usd(balance)}</b></span></div>
            <div className="inputrow">
              <span aria-hidden="true">$</span>
              <input id="stake" inputMode="decimal" autoComplete="off" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^0-9.]/g, ""))} />
              <span className="unit">USD</span>
            </div>
            <div className="chips">
              {STAKES.map((v) => <button key={v} type="button" aria-pressed={stake === v} onClick={() => setRaw(String(v))}>${v}</button>)}
            </div>
          </div>

          <div className="field">
            <div className="field-top"><span>Leverage <b className="mono">{L}x</b></span><span>Suggested {sug}x</span></div>
            <SplashBar value={L} suggested={sug} onChange={setLev} />
          </div>

          <div className="field">
            <div className="field-top"><span>Round</span><span className="mono">Ends {endLabel(now + days * 864e5)}</span></div>
            <div className="seg wide">
              {kind === "duel"
                ? ROUNDS.map((r) => <button key={r.id} type="button" aria-pressed={round === r.id} onClick={() => setRound(r.id)}>{r.label}</button>)
                : (<>
                    <button type="button" aria-pressed={round === "race"} onClick={() => setRound("race")}>Race end</button>
                    <button type="button" aria-pressed={round === "5m"} onClick={() => setRound("5m")}>5 min</button>
                  </>)}
            </div>
          </div>

          <dl className="outcome">
            <div><dt>Max loss</dt><dd className="down">{usd(stake, 0)}</dd></div>
            <div><dt>Break-even</dt><dd>{ready && breakEven != null ? signedPct(breakEven, 2) : "…"}</dd></div>
            <div><dt>Max win</dt><dd className="up">{ready ? usd(net * MAX_MULT - stake, 0) : "…"}</dd></div>
          </dl>

          <p className="mode-note">
            {mode === "chain"
              ? sol < 0.01 ? <>Needs devnet SOL: <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a></> : "Solana devnet, test USD"
              : "Practice mode"}
          </p>
          <CoinGeckoBadge />
        </div>
        <div className="tk-foot">
          {mode === "chain" && balance < 1 ? (
            <button type="button" className="cta" disabled={busy} onClick={getUsd}>{busy ? "Minting…" : "Get 1,000 test USD"}</button>
          ) : (
            <button type="button" className="cta" disabled={!ready || busy || stake > balance} onClick={dive}>
              {!under ? (err ? "Bets paused" : "Loading…") : busy ? "Confirm in wallet…" : stake > balance ? "Not enough balance" : stake <= 0 ? "Enter a stake" : "Place bet"}
            </button>
          )}
          {!under && err && <p className="helper">Waiting for fresh CoinGecko data.</p>}
          {txErr && <p className="tx-err" role="alert">{txErr}</p>}
        </div>
      </aside>
    </main>
  );
}

// CoinGecko's 250px logo for the large spots; lists keep the 64px one
const bigImg = (url: string) => url.replace("/small/", "/large/").replace("/thumb/", "/large/");

/** Keeps an element as tall as the screen below its top edge. The edge moves as the page scrolls until a
 * sticky panel sticks, so the height (the --fit-h variable) is refit on scroll and resize. */
function useFitHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const fit = () => {
      raf = 0;
      el.style.setProperty("--fit-h", `${window.innerHeight - Math.max(16, el.getBoundingClientRect().top) - 16}px`);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(fit); };
    fit();
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    return () => { removeEventListener("scroll", queue); removeEventListener("resize", queue); cancelAnimationFrame(raf); };
  }, []);
  return ref;
}

const sideLabel = (kind: "duel" | "race", s: Side) => (kind === "duel" ? (s === "long" ? "Closes in" : "Falls back") : s === "long" ? "Pulls ahead" : "Falls behind");

/** One side of the duel face-off: logo, rank, symbol and name, then market cap and 24h volume. */
function VsSide({ coin, cap, role, right }: { coin: BoardCoin; cap: number; role: string; right?: boolean }) {
  return (
    <div className={`vs-side${right ? " right" : ""}`}>
      <div className="vs-id">
        <img src={bigImg(coin.image)} alt="" />
        <div>
          <span className="vs-rank">#{coin.rank} {role}</span>
          <b>{coin.symbol}</b>
          <small>{coin.name}</small>
        </div>
      </div>
      <dl>
        <div><dt>Market cap</dt><dd>{compactUsd(cap)}</dd></div>
        <div><dt>24h volume</dt><dd>{coin.volume != null ? compactUsd(coin.volume) : "…"}</dd></div>
      </dl>
    </div>
  );
}

/** A row of pixel squares lit from the left: the duel list's closeness meter and the face-off track. */
function Cells({ n, lit }: { n: number; lit: number }) {
  return (
    <span className="cells" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <i key={i} className={i < lit ? "on" : ""} />)}
    </span>
  );
}

// "14 Dec, 19:01 UTC": rounds settle on UTC data, so the end time is shown in UTC
function endLabel(ms: number) {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })}, ${d.toISOString().slice(11, 16)} UTC`;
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
    <section className="panel pod">
      <div className="panel-head"><h2>My pod</h2><span className="count">{mine.length}</span></div>
      {mine.length === 0 ? (
        <p className="sub">No bets yet.</p>
      ) : (
        <div className="pod-table" role="table" aria-label="Your bets">
          <div className="pod-row pod-th" role="row">
            <span role="columnheader">Type</span><span role="columnheader">Bet</span><span role="columnheader">Stake</span>
            <span role="columnheader">Status</span><span role="columnheader">P&amp;L</span>
          </div>
          {mine.map((b) => {
            const cur = b.settled?.value ?? currentValue(b, duels, race, caps);
            const pay = b.settled?.payout ?? (cur != null ? betPayout(b, cur) : null);
            const pnl = pay != null ? pay - b.stake : null;
            const state = b.settled ? (pnl != null && pnl >= 0 ? "won" : "lost") : b.expiresAt <= now ? "settling" : "open";
            return (
              <div key={b.id} className="pod-row" role="row">
                <span role="cell"><span className={`tag ${b.kind === "duel" ? "blue" : "violet"}`}>{b.kind === "duel" ? "Duel" : "Race"}</span></span>
                <span role="cell" className="pod-title">{b.title}</span>
                <span role="cell" className="mono">${b.stake} at {b.lev}x</span>
                <span role="cell">
                  <span className={`tag ${state === "won" ? "up" : state === "lost" ? "down" : state === "settling" ? "amber" : ""}`}>
                    {state === "won" ? "Won" : state === "lost" ? "Lost" : state === "settling" ? "Settling" : `${countdown(b.expiresAt - now)} left`}
                  </span>
                </span>
                <span role="cell" className={`mono pnl ${pnl == null || pnl === 0 ? "" : pnl > 0 ? "up" : "down"}`}>{pnl != null ? signedUsd(pnl) : "…"}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
