"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import MotionChart from "./MotionChart";
import MotionSelect from "./MotionSelect";
import MotionLoader from "./MotionLoader";
import { addDays, rangeDates, WEARABLE_START } from "@/lib/motion/range";
import { assembleMotion, sourceResult } from "@/lib/motion/assemble";
import { STRENGTH_TTL, WEARABLE_TTL } from "@/lib/motion/cache-policy";
import { assistanceProgress, calendarActivity, comparisonKey, dateLabel, timeLabel, decimal, displayLoad, inRange, matchingSetCount, paceLabel, pointsWithTrend, runningSummary, selectedRange, sleepLabel, strengthProgress, type Period } from "@/lib/motion/presentation";
import type { CalendarDay, MotionHistory, SourceResult, WearableDay } from "@/lib/motion/types";

function Range({ label, value, onChange }: { label: string; value: Period; onChange: (period: Period) => void }) {
  return <div className="motion-range" role="group" aria-label={`${label} time range`}>{([["7", "Week"], ["30", "Month"], ["all", "All"]] as const).map(([period, text]) => <button key={period} type="button" aria-pressed={value === period} onClick={() => onChange(period)}>{text}</button>)}</div>;
}
function Head({ number, title, children }: { number: string; title: string; children?: React.ReactNode }) {
  return <div className="motion-section-head"><div><h2 className="section-num motion-section-label">{number} / {title}</h2></div>{children}</div>;
}
function describeDay(day: CalendarDay): string {
  const date = new Date(`${day.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${date} · ${calendarActivity(day)}`;
}
function FitbitStatus({ history }: { history: MotionHistory | null }) {
  const source = history?.wearable;
  const observedAt = source?.data?.days.map(day => day.observedAt).sort().at(-1);
  return <div className="motion-device" aria-label="Fitbit Air">
    <div className="motion-device-heading"><span>Fitbit Air</span><span className="motion-device-state" aria-hidden="true"><i/></span></div>
    {observedAt ? <time dateTime={observedAt} title="Latest successful source observation; not a device-sync watermark">Last refreshed {new Date(observedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Detroit", timeZoneName: "short" })}</time> : <span className="motion-device-refreshed">Last refresh unavailable</span>}
  </div>;
}
function Consistency({ history }: { history: MotionHistory }) {
  const [period, setPeriod] = useState<Period>("all"), [picked, setPicked] = useState<string>();
  const range = selectedRange(history.range, period), calendar = new Map(history.calendar.map(day => [day.date, day]));
  const days = rangeDates(range).map(date => calendar.get(date) ?? ({ date, wearableCoverage: date < WEARABLE_START ? "not_tracked" : history.wearable.data ? "missing" : "unavailable", runningSessions: null, strengthSessions: history.strength.data ? 0 : null, strengthCoverage: history.strength.data ? "log_only" : "unavailable" } satisfies CalendarDay));
  const runs = days.filter(day => (day.runningSessions ?? 0) > 0).length, lifts = days.filter(day => (day.strengthSessions ?? 0) > 0).length;
  const training = days.filter(day => (day.runningSessions ?? 0) > 0 || (day.strengthSessions ?? 0) > 0).length;
  const recorded = days.filter(day => ["closed", "provisional"].includes(day.wearableCoverage)).length;
  const firstVisible = days.findIndex(day => day.date >= WEARABLE_START || (day.runningSessions ?? 0) > 0 || (day.strengthSessions ?? 0) > 0);
  const graphDays = firstVisible >= 0 ? days.slice(firstVisible) : [];
  const selected = graphDays.find(day => day.date === picked) ?? graphDays.at(-1);
  const offset = (new Date(`${graphDays[0]?.date ?? range.start}T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (CalendarDay | null)[] = [...Array<null>(offset).fill(null), ...graphDays];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  return <section className="motion-section" aria-labelledby="consistency-title"><div id="consistency-title"><Head number="01" title="Consistency"><Range label="Consistency" value={period} onChange={setPeriod}/></Head></div>
    <div className="motion-overview">{[["Training days", !history.wearable.data && !history.strength.data ? null : training], ["Running days", history.wearable.data ? runs : null], ["Strength days", history.strength.data ? lifts : null], ["Recorded days", history.wearable.data ? recorded : null]].map(([label, value]) => <div key={label}><span className="motion-label">{label}</span><div className="motion-value">{value ?? "—"}</div></div>)}</div>
    <p className="motion-meta motion-calendar-caption">{dateLabel(range.start)} – {dateLabel(addDays(range.endExclusive, -1))}</p>
    <div className="motion-calendar-scroll"><div className="motion-calendar" role="group" aria-label="Recorded activity calendar">{weeks.map((week, i) => <div className="motion-week" key={i}>{week.map((day, j) => {
      if (!day) return <span className="motion-cell out" key={`out-${j}`}/>;
      const run = (day.runningSessions ?? 0) > 0, lift = (day.strengthSessions ?? 0) > 0;
      if (day.wearableCoverage === "not_tracked" && !run && !lift) return <span key={day.date} className="motion-cell out" aria-hidden="true"/>;
      const state = run && lift ? "both" : run ? "run" : lift ? "lift" : ["missing", "unavailable"].includes(day.wearableCoverage) ? "missing" : day.wearableCoverage === "not_tracked" ? "untracked" : "none";
      return <button key={day.date} type="button" className={`motion-cell ${state}`} title={describeDay(day)} aria-label={describeDay(day)} aria-pressed={selected?.date === day.date}
        onFocus={() => setPicked(day.date)} onPointerEnter={() => setPicked(day.date)} onClick={() => setPicked(day.date)} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault(); const delta = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key]!;
          const target = event.currentTarget.closest(".motion-calendar")?.querySelector<HTMLButtonElement>(`[data-date="${addDays(day.date, delta)}"]`); target?.focus();
        }} data-date={day.date}/>;
    })}</div>)}</div></div>
    <div className="motion-calendar-legend"><span><i className="lift"/>Strength</span><span><i className="run"/>Running</span><span><i className="none"/>No workout</span><span><i className="missing"/>Missing</span><span><i className="both"/>Both</span></div>
    <p className="motion-day-detail" aria-live="polite">{selected && describeDay(selected)}</p>
  </section>;
}
function Running({ history }: { history: MotionHistory }) {
  const [distancePeriod, setDistancePeriod] = useState<Period>("all"), [pacePeriod, setPacePeriod] = useState<Period>("all");
  const distanceRange = selectedRange(history.range, distancePeriod), paceRange = selectedRange(history.range, pacePeriod);
  const source = history.wearable.data, runs = source?.runs ?? [];
  const distance = runningSummary(history, distanceRange), pace = runningSummary(history, paceRange);
  const distancePoints = pointsWithTrend(runs.map(run => ({ id: run.id, date: run.date, value: run.distanceMeters === null ? null : run.distanceMeters / 1000, detail: `${timeLabel(run.startAt)} · ${decimal(run.elapsedSeconds / 60)} min elapsed` }))).filter(point => inRange(point.date, distanceRange));
  const pacePoints = pointsWithTrend(runs.map(run => ({ id: run.id, date: run.date, value: run.elapsedPaceSecondsPerKm, detail: `${decimal(run.distanceMeters === null ? null : run.distanceMeters / 1000)} km` }))).filter(point => inRange(point.date, paceRange));
  return <section className="motion-section"><Head number="02" title="Running"><span className="motion-meta">Running + treadmill sessions</span></Head><div className="motion-running-grid">
    <div className="motion-panel"><h3>Distance</h3><div className="motion-value">{decimal(distance.distanceMeters === null ? null : distance.distanceMeters / 1000)} <span>km</span></div>
      <p className="motion-sub">Total running distance</p><Range label="Distance" value={distancePeriod} onChange={setDistancePeriod}/>
      <MotionChart valueLabel="Distance" label="Running distance" points={distancePoints} range={distanceRange} zero format={value => `${decimal(value, 2)}${value === null ? "" : " km"}`} trendLabel="3-session EMA (per run)"/>
    </div>
    <div className="motion-panel"><h3>Pace</h3><div className="motion-value">{paceLabel(pace.pace)} <span>min/km</span></div><p className="motion-sub" title="Distance-weighted average: total elapsed time divided by total eligible distance">Average for selected range · includes pauses</p><Range label="Pace" value={pacePeriod} onChange={setPacePeriod}/>
      <MotionChart valueLabel="Run pace" axisFormat={paceLabel} label="Pace" points={pacePoints} range={paceRange} format={value => `${paceLabel(value)}${value === null ? "" : " /km"}`} trendLabel="3-session EMA"/>

    </div>
  </div></section>;
}
function LoadInfo({ description }: { description: string }) {
  const [open, setOpen] = useState(false);
  const id = useId(), container = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape); };
  }, [open]);
  return <span ref={container} className="motion-load-info" onPointerEnter={event => { if (event.pointerType === "mouse") setOpen(true); }} onPointerLeave={event => { if (event.pointerType === "mouse") setOpen(false); }}>
    <button type="button" aria-label="About exercise weights and best sets" aria-expanded={open} aria-describedby={open ? id : undefined} onClick={() => setOpen(true)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}><span aria-hidden="true">i</span></button>
    {open && <span id={id} role="tooltip" className="motion-load-tooltip">{description}</span>}
  </span>;
}

function Strength({ history }: { history: MotionHistory }) {
  const [period, setPeriod] = useState<Period>("all"), [group, setGroup] = useState("Chest"), [exerciseId, setExerciseId] = useState(""), [keyChoice, setKeyChoice] = useState(""), [selectedId, setSelectedId] = useState<string>(), [unit, setUnit] = useState<"lb" | "kg">("lb");
  const data = history.strength.data, exercises = data?.exercises ?? [];
  const groupOrder = ["chest", "back", "shoulders", "legs", "biceps", "triceps", "forearms", "core"];
  const groups = [...new Set(exercises.flatMap(exercise => exercise.muscleGroups))].sort((a,b) => {
    const rank = (name: string) => { const index = groupOrder.indexOf(name.toLowerCase()); return index < 0 ? groupOrder.length : index; };
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const activeGroup = groups.find(name => name.toLowerCase() === group.toLowerCase()) ?? groups[0] ?? "";
  const available = exercises.filter(exercise => exercise.muscleGroups.includes(activeGroup));
  const exercise = available.find(exercise => exercise.id === exerciseId) ?? available[0];
  const keys = [...new Map((data?.sets ?? []).filter(set => set.exerciseId === exercise?.id).map(set => [comparisonKey(set), set])).entries()].sort(([a],[b]) => a.localeCompare(b));
  const key = keys.find(([key]) => key === keyChoice)?.[0] ?? keys[0]?.[0] ?? "";
  const comparison = keys.find(([k]) => k === key)?.[1];
  const assisted = comparison?.loadBasis === "assistance";
  const progress = assisted ? assistanceProgress(data?.sets ?? [], data?.sessions ?? [], key) : strengthProgress(data?.topSets ?? [], data?.personalRecords ?? [], key);
  const range = selectedRange(history.range, period);
  const points = pointsWithTrend(progress.history.map(record => ({ id: `${record.sessionId}:${record.position}`, date: record.date, value: displayLoad(record.loadKg, unit), detail: `${record.reps} reps` }))).filter(point => inRange(point.date, range));
  const selectedPoint = points.find(point => point.id === selectedId) ?? points.at(-1);
  const selected = progress.history.find(record => `${record.sessionId}:${record.position}` === selectedPoint?.id);
  const load = (kg: number | null) => decimal(displayLoad(kg, unit), 1);
  const setCount = selected && data ? matchingSetCount(data.sets, selected) : 0;
  const convention = exercise?.loadConvention.split(/\\n|\n/)[0]?.trim();
  const loadDescription = assisted ? "Assistance weight. Less assistance = a better PR."
    : comparison?.loadBasis === "per_hand" ? `Weight per hand.${convention?.includes("repetitions per arm") ? " Reps per arm." : ""}`
    : comparison?.loadBasis === "stack" ? "Displayed stack weight."
    : convention?.includes("25 lb starting resistance") ? "Both sides’ plates + 25 lb starting resistance."
    : convention?.includes("including bar") ? "Total weight, including the bar."
    : convention?.includes("Combined load across both arms") ? "Both arms’ combined weight. Reps per arm."
    : convention?.includes("One dumbbell") ? "One dumbbell’s weight. Reps per leg."
    : comparison?.loadBasis === "total" ? "Total weight."
    : comparison?.loadBasis === "bodyweight" ? "Bodyweight exercise."
    : "Weight as logged.";
  const eligible = comparison && ["total", "per_hand", "stack", "assistance"].includes(comparison.loadBasis);
  return <section className="motion-section"><Head number="03" title="Strength"><span className="motion-meta">Independent strength log</span></Head>
    {!data ? <p className="motion-sub">Strength source unavailable. Other sections remain usable.</p> : <>
      <div className="motion-tabs" role="group" aria-label="Muscle group">{groups.map(name => <button key={name} aria-pressed={activeGroup === name} onClick={() => { setGroup(name); setSelectedId(undefined); }}>{name.replace(/\b\w/g, letter => letter.toUpperCase())}</button>)}</div>
      <div className="motion-exercise-bar"><div className="motion-exercise-selects">
        <MotionSelect className="motion-exercise-select" label="Select exercise" value={exercise?.id ?? ""} onChange={value => { setExerciseId(value); setSelectedId(undefined); }} disabled={!available.length} options={available.length ? available.map(exercise => ({ value: exercise.id, label: exercise.name })) : [{ value: "", label: "No exercises logged" }]}/>
        {keys.length > 1 && <MotionSelect label="Equipment and load comparison" value={key} onChange={value => { setKeyChoice(value); setSelectedId(undefined); }} options={keys.map(([key, set], index) => ({ value: key, label: `${set.loadBasis.replaceAll("_", " ")} · setup ${index + 1}` }))}/>}
      </div><div className="motion-exercise-tools"><LoadInfo key={`${exercise?.id}:${key}`} description={loadDescription}/><MotionSelect className="motion-unit-select" label="Weight unit" value={unit} onChange={value => setUnit(value as "lb" | "kg")} options={[{ value: "lb", label: "lb" }, { value: "kg", label: "kg" }]}/></div></div>
      {!eligible && comparison && <p className="motion-sub">This load basis is excluded from top-set and PR comparisons.</p>}
      <div className="motion-strength-grid"><div className="motion-readout">
        <div><span className="motion-label">Personal record</span><div className="motion-value">{load(progress.best?.loadKg ?? null)} <span>{unit}{progress.best ? ` × ${progress.best.reps}` : ""}</span></div><p className="motion-sub">{progress.best ? dateLabel(progress.best.date) : "No eligible personal record"}</p></div>
        <div><span className="motion-label">Selected session</span><div className="motion-value">{load(selected?.loadKg ?? null)} <span>{unit}</span></div><p className="motion-sub">{selected ? <><span className="motion-session-date">{dateLabel(selected.date)}</span>{selected.reps} reps × {setCount} {setCount === 1 ? "set" : "sets"}</> : "No eligible session in range"}</p></div>
      </div><div><Range label="Strength" value={period} onChange={setPeriod}/><MotionChart variant="strength" valueLabel="Best set" label={assisted ? "Assistance progression; lower is better" : "Strength progression"} points={points} range={range} format={value => `${decimal(value)}${value === null ? "" : ` ${unit}`}`} trendLabel="3-session EMA" selectedId={selectedPoint?.id} onSelect={setSelectedId}/></div></div>
    </>}
  </section>;
}
type RestKey = "sleepMinutes" | "restingHeartRateBpm" | "hrvMilliseconds";
function RestMetric({ history, name, metric, unit }: { history: MotionHistory; name: string; metric: RestKey; unit: string }) {
  const [period, setPeriod] = useState<Period>("all"), [selectedId, setSelectedId] = useState<string>();
  const range = selectedRange(history.range, period), data = history.wearable.data;
  const byDate = new Map(data?.days.map(day => [day.date, day]) ?? []);
  const dates = rangeDates({ start: data?.historyStart && data.historyStart < range.start ? data.historyStart : range.start, endExclusive: range.endExclusive });
  function detail(day: WearableDay | undefined, date: string) {
    if (date < WEARABLE_START) return "Before device tracking";
    if (!data) return "Wearable source unavailable";
    if (!day) return "Wearable observation missing";
    const state = day[metric].state;
    return [state !== "observed" ? state === "empty" ? "No measurement returned" : "Measurement ambiguous" : "",
      metric === "sleepMinutes" && day.sleepProcessing === "pending" ? "Sleep processing pending" : ""].filter(Boolean).join(" · ");
  }
  const points = pointsWithTrend(dates.map(date => ({ id: date, date, value: byDate.get(date)?.[metric].value ?? null, detail: detail(byDate.get(date), date) }))).filter(point => inRange(point.date, range));
  const selected = points.find(point => point.id === selectedId) ?? points.findLast(point => point.value !== null) ?? points.at(-1);
  const format = (value: number | null) => metric === "sleepMinutes" ? sleepLabel(value) : `${decimal(value)}${value === null ? "" : ` ${unit}`}`;
  return <div className="motion-panel"><h3>{name}</h3><div className="motion-value">{metric === "sleepMinutes" ? sleepLabel(selected?.value ?? null) : <>{decimal(selected?.value ?? null)} <span>{unit}</span></>}</div>
    <p className="motion-sub">{selected ? dateLabel(selected.date) : "No observation"}</p>
    <Range label={name} value={period} onChange={setPeriod}/><MotionChart variant="rest" valueLabel="Daily value" axisFormat={value => metric === "sleepMinutes" ? `${decimal(value / 60)}h` : decimal(value)} label={name} points={points} range={range} format={format} selectedId={selected?.id} onSelect={setSelectedId}/>
  </div>;
}
export default function MotionDashboard() {
  const [storedHistory, setHistory] = useState<MotionHistory | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [now, setNow] = useState(Date.now);
  const history = useMemo(() => {
    if (!storedHistory) return null;
    function age<T>(source: SourceResult<T>, ttl: number): SourceResult<T> {
      return source.status === "unavailable" ? source : sourceResult({ status: "fulfilled", value: { data: source.data, readAt: source.readAt } }, ttl, now);
    }
    return { ...assembleMotion(storedHistory.range, age(storedHistory.wearable, WEARABLE_TTL), age(storedHistory.strength, STRENGTH_TTL)), historyComplete: storedHistory.historyComplete };
  }, [storedHistory, now]);
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/motion/history/", { credentials: "same-origin", cache: "no-store", signal: controller.signal });
      const payload = await response.json();
      if (!payload.historyComplete) throw new Error("unavailable");
      if (controller.signal.aborted || document.visibilityState === "hidden") return;
      setHistory(payload); setNow(Date.now());
    } catch { if (!controller.signal.aborted) { setHistory(null); setError("Motion could not load the activity history. Try again when the sources are available."); } }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(clock);
  }, []);
  useEffect(() => {
    void load();
    // Re-read source freshness when returning to the page.
    const hidden = () => { if (document.visibilityState === "hidden") { active.current?.abort(); setHistory(null); } else void load(); };
    const clear = () => { active.current?.abort(); setHistory(null); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void load(); };
    document.addEventListener("visibilitychange", hidden); window.addEventListener("pagehide", clear); window.addEventListener("pageshow", restore);
    return () => { active.current?.abort(); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", clear); window.removeEventListener("pageshow", restore); };
  }, [load]);
  return <div className="container inner-page motion-page">
    <div className="page-heading motion-hero">
      <div>
        <div className="eyebrow">Personal training log</div>
        <h1 className="page-title">Motion<span className="text-[var(--accent)]">.</span></h1>
      </div>
      <FitbitStatus history={history} />
    </div>
    <>
      {error && <div className="motion-feedback" role="alert">{error} <button onClick={() => void load()}>Try again</button></div>}
      {loading && <MotionLoader compact={!!history} label={history ? "Refreshing activity…" : "Loading activity history…"} />}
      {history && <>
        <Consistency history={history}/><Running history={history}/><Strength history={history}/>
        <section className="motion-section"><Head number="04" title="Rest"><span className="motion-meta">Recorded daily measurements</span></Head><div className="motion-rest-grid"><RestMetric history={history} name="Sleep duration" metric="sleepMinutes" unit="minutes"/><RestMetric history={history} name="Resting heart rate" metric="restingHeartRateBpm" unit="bpm"/><RestMetric history={history} name="Heart rate variability" metric="hrvMilliseconds" unit="ms"/></div></section>
      </>}
    </>
  </div>;
}
