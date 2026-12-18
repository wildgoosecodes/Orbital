import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TooltipContentProps } from 'recharts';
import type { VisualResultCard } from '../../hooks/useAssistantChat';

// Categorical slots in fixed order (never cycled). Validated with the dataviz skill's
// checker against the card surface #14151f in dark mode, all pairs: lightness band,
// chroma, CVD separation, normal-vision floor, and 3:1 contrast all pass. Slot 1 is
// Orbital's indigo, so single-series charts read as the brand colour.
const SERIES = ['#6366f1', '#0ea5c6', '#e0458f', '#d9732b'];
const GRID = '#22232f';
const AXIS_TEXT = '#5b5d70';

const shell = 'w-full rounded-2xl border border-cosmic-border bg-cosmic-surface-2 p-4';

function format(value: number, unit?: string) {
  const n = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
  if (!unit) return n;
  return unit === '%' ? `${n}%` : `${n} ${unit}`;
}

function Legend({ names }: { names: string[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-orbital-text-muted">
      {names.map((name, i) => (
        <li key={i} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i] }} aria-hidden />
          {name}
        </li>
      ))}
    </ul>
  );
}

function SeriesTooltip({ active, payload, label, unit }: TooltipContentProps<number, string> & { unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-cosmic-border bg-cosmic-surface-2 px-3 py-2 shadow-lg">
      <p className="mb-1 text-xs text-orbital-text-faint">{label}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2 text-sm text-orbital-text">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} aria-hidden />
          {payload.length > 1 && <span className="text-orbital-text-muted">{p.name}</span>}
          <span className="font-mono tabular-nums">{format(Number(p.value), unit)}</span>
        </p>
      ))}
    </div>
  );
}

/** The same numbers as plain rows: the accessible alternative to any chart. */
function DataTable({ columns, rows }: { columns: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-cosmic-border">
            {columns.map((c, i) => (
              <th key={i} className="whitespace-nowrap px-2 py-1.5 text-xs font-semibold text-orbital-text-faint">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-cosmic-border/50 last:border-0">
              {row.map((cell, c) => (
                // The first column (names) may wrap at word boundaries; values stay on one line.
                <td key={c} className={`px-2 py-1.5 ${c === 0 ? 'break-words text-orbital-text' : 'whitespace-nowrap font-mono tabular-nums text-orbital-text-muted'}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const tick = { fill: AXIS_TEXT, fontSize: 11 };
const shortLabel = (label: string) => (label.length > 14 ? `${label.slice(0, 13)}…` : label);

function SeriesChart({ card }: { card: VisualResultCard }) {
  const [asTable, setAsTable] = useState(false);
  const labels = card.labels ?? [];
  const series = card.series ?? [];
  const data = labels.map((label, i) => Object.fromEntries([['label', label], ...series.map((s, j) => [`s${j}`, s.values[i]])]));
  // Long category names (or many of them) don't fit under vertical bars on a phone and get
  // silently skipped, so those bar charts run horizontally: one labelled row per category.
  const horizontal = card.kind === 'bar' && (labels.length > 8 || labels.some((l) => l.length > 8));
  const valueAxisWidth = Math.max(28, 8 + 7 * Math.max(...series.flatMap((s) => s.values.map((v) => compact.format(v).length))));
  const tooltip = (
    <Tooltip content={(props) => <SeriesTooltip {...props} unit={card.unit} />} cursor={card.kind === 'bar' ? { fill: GRID, opacity: 0.5 } : { stroke: GRID }} />
  );
  const axes = horizontal ? (
    <>
      <CartesianGrid horizontal={false} stroke={GRID} />
      <XAxis type="number" tick={tick} axisLine={false} tickLine={false} tickFormatter={(v: number) => compact.format(v)} allowDecimals={false} />
      <YAxis type="category" dataKey="label" tick={tick} axisLine={{ stroke: GRID }} tickLine={false} width={96} tickFormatter={shortLabel} interval={0} />
      {tooltip}
    </>
  ) : (
    <>
      <CartesianGrid vertical={false} stroke={GRID} />
      <XAxis dataKey="label" tick={tick} axisLine={{ stroke: GRID }} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
      <YAxis tick={tick} axisLine={false} tickLine={false} width={valueAxisWidth} tickFormatter={(v: number) => compact.format(v)} allowDecimals={false} />
      {tooltip}
    </>
  );
  // Horizontal bars grow with the number of rows instead of squeezing into a fixed box.
  const chartHeight = horizontal ? Math.max(120, labels.length * (10 + 14 * series.length) + 32) : 208;

  return (
    <>
      <div className="mb-1 flex justify-end">
        <button onClick={() => setAsTable((t) => !t)} className="text-xs text-orbital-text-faint hover:text-orbital-text">
          {asTable ? 'Chart' : 'Table'}
        </button>
      </div>
      {asTable ? (
        <DataTable
          columns={['', ...series.map((s) => s.name)]}
          rows={labels.map((label, i) => [label, ...series.map((s) => format(s.values[i], card.unit))])}
        />
      ) : (
        <>
          {series.length > 1 && <Legend names={series.map((s) => s.name)} />}
          <div style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              {card.kind === 'bar' ? (
                <BarChart
                  data={data}
                  layout={horizontal ? 'vertical' : 'horizontal'}
                  margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                  barGap={2}
                  barCategoryGap="20%"
                >
                  {axes}
                  {series.map((s, j) => (
                    <Bar key={j} dataKey={`s${j}`} name={s.name} fill={SERIES[j]} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={36} />
                  ))}
                </BarChart>
              ) : (
                <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  {axes}
                  {series.map((s, j) => (
                    <Line
                      key={j}
                      type="monotone"
                      dataKey={`s${j}`}
                      name={s.name}
                      stroke={SERIES[j]}
                      strokeWidth={2}
                      dot={labels.length <= 14 ? { r: 4, fill: SERIES[j], strokeWidth: 0 } : false}
                      activeDot={{ r: 5, fill: SERIES[j], stroke: '#14151f', strokeWidth: 2 }}
                    />
                  ))}
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </>
      )}
    </>
  );
}

function Breakdown({ card }: { card: VisualResultCard }) {
  const items = card.items ?? [];
  const total = items.reduce((n, i) => n + i.value, 0) || 1;
  return (
    <>
      {/* One stacked bar, 2px surface gaps between parts. */}
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={card.title}>
        {items.map((item, i) => (
          <div key={i} title={`${item.label}: ${format(item.value, card.unit)}`} style={{ width: `${(item.value / total) * 100}%`, background: SERIES[i] }} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 flex-shrink-0 rounded-sm" style={{ background: SERIES[i] }} aria-hidden />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-orbital-text">{item.label}</span>
            <span className="font-mono text-xs tabular-nums text-orbital-text-muted">{format(item.value, card.unit)}</span>
            <span className="w-10 text-right font-mono text-xs tabular-nums text-orbital-text-faint">{Math.round((item.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Progress({ card }: { card: VisualResultCard }) {
  return (
    <ul className="space-y-3">
      {(card.items ?? []).map((item, i) => {
        const target = item.target ?? 100;
        const pct = Math.max(0, Math.min(100, (item.value / target) * 100));
        return (
          <li key={i}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere] text-orbital-text">{item.label}</span>
              <span className="whitespace-nowrap font-mono text-xs tabular-nums text-orbital-text-muted">
                {format(item.value, card.unit)} / {format(target, card.unit)}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cosmic-surface-3" role="meter" aria-valuenow={item.value} aria-valuemin={0} aria-valuemax={target} aria-label={item.label}>
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: SERIES[0] }} />
            </div>
            {item.note && <p className="mt-1 text-xs text-orbital-text-faint">{item.note}</p>}
          </li>
        );
      })}
    </ul>
  );
}

function Stats({ card }: { card: VisualResultCard }) {
  const items = card.items ?? [];
  return (
    <div className={`grid grid-cols-2 gap-3 ${items.length === 3 ? 'sm:grid-cols-3' : items.length >= 4 ? 'sm:grid-cols-4' : ''}`}>
      {items.map((item, i) => (
        <div key={i} className="rounded-xl bg-cosmic-surface-3/60 px-3 py-2.5">
          <p className="font-display text-2xl font-bold tabular-nums text-orbital-text">{format(item.value, card.unit)}</p>
          <p className="text-xs text-orbital-text-muted">{item.label}</p>
          {item.note && <p className="mt-0.5 text-xs text-orbital-text-faint">{item.note}</p>}
        </div>
      ))}
    </div>
  );
}

function formatWhen(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return value.length > 10
    ? d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** An end time on the same day as its start shows only the time. */
function formatEnd(start: string, end: string) {
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || end.length <= 10 || s.toDateString() !== e.toDateString()) return formatWhen(end);
  return e.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function Timeline({ card }: { card: VisualResultCard }) {
  return (
    <ol className="relative space-y-3 border-l border-cosmic-border pl-4">
      {(card.events ?? []).map((e, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-cosmic-surface-2" style={{ background: SERIES[0] }} aria-hidden />
          <p className="font-mono text-xs tabular-nums text-orbital-text-faint">
            {formatWhen(e.start)}
            {e.end && ` – ${formatEnd(e.start, e.end)}`}
          </p>
          <p className="text-sm text-orbital-text [overflow-wrap:anywhere]">{e.label}</p>
          {e.note && <p className="text-xs text-orbital-text-muted">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}

/** A chart, table, or progress view Orbital drew with show_visual. */
export default function VisualCard({ card }: { card: VisualResultCard }) {
  return (
    <figure className={shell}>
      <figcaption className="mb-3">
        <p className="text-sm font-semibold text-orbital-text">{card.title}</p>
        {card.subtitle && <p className="text-xs text-orbital-text-faint">{card.subtitle}</p>}
      </figcaption>
      {(card.kind === 'bar' || card.kind === 'line') && <SeriesChart card={card} />}
      {card.kind === 'breakdown' && <Breakdown card={card} />}
      {card.kind === 'progress' && <Progress card={card} />}
      {card.kind === 'stats' && <Stats card={card} />}
      {card.kind === 'table' && <DataTable columns={card.columns ?? []} rows={card.rows ?? []} />}
      {card.kind === 'timeline' && <Timeline card={card} />}
    </figure>
  );
}
