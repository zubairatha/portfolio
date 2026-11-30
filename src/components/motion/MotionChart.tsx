"use client";
import { useId, useState } from "react";
import { dateLabel, decimal, type ChartPoint } from "@/lib/motion/presentation";
import type { DateRange } from "@/lib/motion/types";

type Props = {
  label: string; points: ChartPoint[]; range: DateRange; format: (value: number | null) => string;
  axisFormat?: (value: number) => string; variant?: "running" | "strength" | "rest";
  zero?: boolean; trendLabel?: string; valueLabel?: string; selectedId?: string; onSelect?: (id: string) => void;
};
const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export default function MotionChart({ label, points, range, format, axisFormat = value => decimal(value, 2), variant = "running", zero, trendLabel = "3-observation EMA", valueLabel = "Recorded value", selectedId, onSelect }: Props) {
  const id = useId().replaceAll(":", ""), [localId, setLocalId] = useState<string>(), [tableOpen, setTableOpen] = useState(false), [tablePage, setTablePage] = useState(0);
  const fallback = points.findLastIndex(point => point.value !== null), found = points.findIndex(point => point.id === (selectedId ?? localId));
  const index = found >= 0 ? found : Math.max(0, fallback), selected = points[index];
  const choose = (i: number) => { const point = points[Math.max(0, Math.min(points.length - 1, i))]; if (point) { setLocalId(point.id); onSelect?.(point.id); } };
  const width = variant === "strength" ? 680 : variant === "rest" ? 320 : 480;
  const height = variant === "strength" ? 240 : variant === "rest" ? 205 : 230;
  const compact = variant === "rest", left = compact ? 42 : 48, right = width - 14, top = 30, bottom = height - 34;
  const values = points.flatMap(point => [point.value, point.trend]).filter((value): value is number => value !== null);
  const min = values.length ? values.reduce((a,b) => Math.min(a,b), Infinity) : 0, max = values.length ? values.reduce((a,b) => Math.max(a,b), -Infinity) : 1;
  const span = Math.max(max - min, 1), raw = Math.max(zero ? max : span, 1) / 4, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1,2,2.5,5,10].map(value => value * power).find(value => value >= raw) ?? power * 10;
  const low = zero ? 0 : Math.max(0, Math.floor((min - span * .12) / step) * step);
  const high = Math.max(low + step, Math.ceil((max + span * .12) / step) * step);
  // Same-day sessions occupy separate inspectable positions without changing civil dates.
  const start = Date.parse(`${range.start}T00:00:00Z`), end = Date.parse(`${range.endExclusive}T00:00:00Z`);
  const counts = new Map<string, number>(), occurrences = new Map<string, number>();
  for (const point of points) counts.set(point.date, (counts.get(point.date) ?? 0) + 1);
  const xs = points.map(point => {
    const order = occurrences.get(point.date) ?? 0; occurrences.set(point.date, order + 1);
    const fraction = (order + 1) / ((counts.get(point.date) ?? 1) + 1);
    return left + ((Date.parse(`${point.date}T00:00:00Z`) + fraction * 86_400_000 - start) / Math.max(end - start, 86_400_000)) * (right - left);
  });
  const y = (value: number) => bottom - (value - low) / (high - low) * (bottom - top);
  const segments = (key: "value" | "trend") => {
    const result: string[][] = []; let current: string[] = [];
    points.forEach((point,i) => { if (point[key] === null) { if (current.length) result.push(current); current = []; } else current.push(`${xs[i].toFixed(2)},${y(point[key]!).toFixed(2)}`); });
    if (current.length) result.push(current); return result;
  };
  const actual = segments("value"), trend = segments("trend"), path = (segment: string[]) => `M${segment.join(" L")}`;
  const message = selected ? `${shortDate(selected.date)} · ${format(selected.value)}${selected.trend !== null ? ` · EMA ${format(selected.trend)}` : ""}${selected.detail ? ` · ${selected.detail}` : ""}` : "No recorded observations in this range.";
  const hover = selected ? `${shortDate(selected.date)} · ${format(selected.value)}` : "";
  const hoverWidth = Math.min(right - left, Math.max(66, hover.length * 5.6 + 13));
  const hoverCenter = Math.max(left + hoverWidth / 2, Math.min(right - hoverWidth / 2, xs[index] ?? left));
  const pageCount = Math.ceil(points.length / 50), safePage = Math.min(tablePage, Math.max(0, pageCount - 1));
  const tickCount = Math.min(8, Math.round((high - low) / step) + 1), dates = compact ? 3 : 5;
  return <div className={`motion-chart motion-chart-${variant}`}>
    <svg viewBox={`0 0 ${width} ${height}`} role="group" tabIndex={points.length ? 0 : -1} aria-label={`${label}. Use left and right arrow keys to inspect observations.`}
      aria-describedby={`${id}-detail`} onKeyDown={event => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
          event.preventDefault(); choose(event.key === "Home" ? 0 : event.key === "End" ? points.length - 1 : index + (event.key === "ArrowLeft" ? -1 : 1));
        }
      }} onPointerMove={event => {
        if (!points.length || event.pointerType === "touch") return;
        const rect = event.currentTarget.getBoundingClientRect(), px = (event.clientX - rect.left) / rect.width * width;
        choose(xs.reduce((best, x, i) => Math.abs(x - px) < Math.abs(xs[best] - px) ? i : best, 0));
      }} onClick={event => {
        if (!points.length) return;
        const rect = event.currentTarget.getBoundingClientRect(), px = (event.clientX - rect.left) / rect.width * width;
        choose(xs.reduce((best, x, i) => Math.abs(x - px) < Math.abs(xs[best] - px) ? i : best, 0));
      }}>
      <title>{label}</title>
      <defs><linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--motion-sage)" stopOpacity=".18"/><stop offset="100%" stopColor="var(--motion-sage)" stopOpacity=".015"/></linearGradient><clipPath id={`${id}-clip`}><rect x={left - 5} y={top - 6} width={right - left + 10} height={bottom - top + 12}/></clipPath></defs>
      {Array.from({ length: tickCount }, (_, i) => { const value = low + step * i; return <g key={i} aria-hidden="true"><path d={`M${left} ${y(value)}H${right}`} className="motion-gridline"/><text className="motion-axis" x={left - 8} y={y(value) + 3} textAnchor="end">{axisFormat(value)}</text></g>; })}
      {Array.from({ length: dates }, (_, i) => { const date = new Date(start + Math.max(end - start - 86_400_000, 0) * i / (dates - 1)).toISOString().slice(0, 10); return <text className="motion-axis" aria-hidden="true" key={i} x={left + (right - left) * i / (dates - 1)} y={height - 13} textAnchor={i === 0 ? "start" : i === dates - 1 ? "end" : "middle"}>{shortDate(date)}</text>; })}
      {!values.length ? <g><rect x={left} y={top} width={right - left} height={bottom - top} rx="4" fill="var(--panel)" opacity=".5"/><text x={(left + right) / 2} y={(top + bottom) / 2} textAnchor="middle">No recorded data in range</text></g> : <g aria-hidden="true" clipPath={`url(#${id}-clip)`}>
        {actual.filter(segment => segment.length > 1).map((segment,i) => <path key={`fill-${i}`} d={`${path(segment)} L${segment.at(-1)!.split(",")[0]},${bottom} L${segment[0].split(",")[0]},${bottom} Z`} fill={`url(#${id}-fill)`}/>)}
        {actual.map((segment,i) => <path key={`actual-${i}`} d={path(segment)} className="motion-actual"/>)}
        {trend.map((segment,i) => <path key={`trend-${i}`} d={path(segment)} className="motion-trend"/>)}
        {points.map((point, i) => point.value !== null && (i % Math.max(1, Math.ceil(points.length / 160)) === 0 || i === index) ? <circle key={point.id} cx={xs[i]} cy={y(point.value)} r={points.length > 25 ? 2 : 3.2} fill="var(--motion-sage)" stroke="var(--paper)" strokeWidth="1"/> : null)}
      </g>}
      {selected && <g aria-hidden="true"><line x1={xs[index]} x2={xs[index]} y1={top} y2={bottom} className="motion-cursor"/>{selected.value !== null && <><circle cx={xs[index]} cy={y(selected.value)} r="9" fill="var(--accent)" opacity=".14"/><circle cx={xs[index]} cy={y(selected.value)} r="4.8" fill="var(--accent)" stroke="var(--paper)" strokeWidth="1.7"/></>}<rect x={hoverCenter - hoverWidth / 2} y="3" width={hoverWidth} height="19" rx="3" className="motion-hover-bg"/><text x={hoverCenter} y="16" textAnchor="middle" className="motion-hover-label">{hover}</text></g>}
    </svg>
    <div className="motion-chart-legend"><span><i/>{valueLabel}</span>{points.some(point => point.trend !== null) || trendLabel ? <span><i className="trend"/>{trendLabel}</span> : null}</div>
    <p id={`${id}-detail`} className="motion-chart-detail" aria-live="polite" aria-atomic="true">{message}</p>
    <details className="motion-chart-data" onToggle={event => setTableOpen(event.currentTarget.open)}><summary>View chart data</summary>
      {tableOpen && <>
        {!!points.length && <div className="motion-chart-controls"><button type="button" disabled={index <= 0} onClick={() => choose(index - 1)} aria-label={`Previous observation in ${label}`}>Previous</button><span>{index + 1} / {points.length}</span><button type="button" disabled={index >= points.length - 1} onClick={() => choose(index + 1)} aria-label={`Next observation in ${label}`}>Next</button></div>}
        <div className="motion-table-scroll"><table><caption>{label} · {points.length} observations</caption><thead><tr><th scope="col">Date</th><th scope="col">Recorded</th><th scope="col">EMA</th><th scope="col">Details</th></tr></thead><tbody>{points.slice(safePage * 50, safePage * 50 + 50).map(point => <tr key={point.id}><th scope="row">{dateLabel(point.date)}</th><td>{format(point.value)}</td><td>{format(point.trend)}</td><td>{point.detail ?? "—"}</td></tr>)}</tbody></table></div>{pageCount > 1 && <div className="motion-chart-controls"><button disabled={safePage === 0} onClick={() => setTablePage(safePage - 1)}>Previous page</button><span>{safePage + 1} / {pageCount}</span><button disabled={safePage + 1 >= pageCount} onClick={() => setTablePage(safePage + 1)}>Next page</button></div>}
      </>}
    </details>
  </div>;
}
