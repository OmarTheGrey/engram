// The console's charts (card GV24, docs/design/govern-console.md): hand-built
// SVG and HTML, no chart library. Every chart states its units on its axes,
// labels its marks directly where it can, carries a text summary for a screen
// reader (role img and an aria-label, or a table beside it), a native tooltip
// on every mark (an SVG title), and colours from the design tokens only: no
// 3D, no gradient, no decoration.
import {
  type Breakdown,
  type DecisionCounts,
  type HistogramBar,
  OUTCOME_TEXT,
  OUTCOMES,
  type SeriesBucket,
} from "@engram/view";
import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from "react";

/** What is drawn of an act's outcomes, and how many of each: the ones that never happened are left out, but for the three a gate gives. */
export function OutcomeLegend({ counts }: { counts: DecisionCounts }) {
  return (
    <ul className="legend">
      {OUTCOMES.filter((o) => o !== "ask" || counts.ask > 0).map((o) => (
        <li key={o} className={`key-${o}`}>
          {OUTCOME_TEXT[o]} {counts[o]}
        </li>
      ))}
    </ul>
  );
}

/** Whole round numbers for an axis over a count, from 0 to at least `max`: 0, step, 2 step, ... */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw && Number.isInteger(s)) ?? 10 * mag;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(6));
}

/** A small figure: a label and a value, with a line under it. */
export function Stat({
  label,
  value,
  sub,
  tone,
  testid,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: "allow" | "deny" | "ask" | "warn" | "neutral";
  testid?: string;
}) {
  return (
    <div className={`stat tone-${tone ?? "neutral"}`} data-testid={testid}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub !== undefined && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

/** A rule's or a scope's name, which breaks after a slash or a colon before it breaks in a word. */
function Broken({ name }: { name: string }) {
  const parts = name.split(/(?<=[/:])/);
  let at = 0;
  return parts.map((p) => {
    at += p.length;
    return (
      <Fragment key={at}>
        {p}
        <wbr />
      </Fragment>
    );
  });
}

/**
 * Rows of a breakdown as labelled bars, each split by decision, longest
 * first, its count printed at its end; the bars share one scale.
 */
export function BarList({
  rows,
  limit = 12,
  plain = false,
  split = false,
  names = false,
  testid,
  label,
}: {
  rows: readonly Breakdown[];
  limit?: number;
  /** The rows are not decisions: one colour, no split. */
  plain?: boolean;
  /** Says each row's outcomes other than allowed beside its count, where a bar may be too short to show them. */
  split?: boolean;
  /** The rows are names (an operation, an actor), not rules: in the interface's face. */
  names?: boolean;
  testid?: string;
  label: string;
}) {
  const shown = rows.slice(0, limit);
  const max = Math.max(1, ...shown.map((r) => r.total));
  if (shown.length === 0) return <p className="muted">Nothing to show.</p>;
  return (
    <ul
      className={`barlist${split ? " split" : ""}${names ? " names" : ""}`}
      data-testid={testid}
      aria-label={label}
    >
      {shown.map((r) => (
        <li key={r.key} className="barlist-row" data-key={r.key}>
          <span className="barlist-key" title={r.key}>
            <Broken name={r.key} />
          </span>
          <span className="barlist-track" aria-hidden="true">
            {OUTCOMES.map((k) =>
              r[k] === 0 ? null : (
                <span
                  key={k}
                  className={`meter-seg seg-${plain ? "plain" : k}`}
                  style={{ width: `max(3px, ${(100 * r[k]) / max}%)` }}
                  title={plain ? `${r.key}: ${r.total}` : `${r.key}, ${OUTCOME_TEXT[k]}: ${r[k]}`}
                />
              ),
            )}
          </span>
          <span className="barlist-count num">
            <strong>{r.total}</strong>
            {split && (
              <span className="barlist-split" aria-hidden="true">
                {OUTCOMES.filter((k) => k !== "allow" && r[k] > 0)
                  .map((k) => `${r[k]} ${OUTCOME_TEXT[k]}`)
                  .join(", ")}
              </span>
            )}
            {!plain && (
              <span className="sr-only">
                {" "}
                ({OUTCOMES.map((k) => `${r[k]} ${OUTCOME_TEXT[k]}`).join(", ")})
              </span>
            )}
          </span>
        </li>
      ))}
      {rows.length > limit && (
        <li className="barlist-more muted">and {rows.length - limit} more</li>
      )}
    </ul>
  );
}

/** A chart's width before it is measured, and its height. */
const WIDTH = 1040;
const H = 230;
/** The room a label on the x axis needs, in pixels. */
const LABEL = 96;

/**
 * Draws a chart at the width its frame has, measured and followed as the
 * window changes, so its words keep their size on a phone.
 */
function Sized({ children }: { children: (width: number) => ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(WIDTH);
  useLayoutEffect(() => {
    const el = frame.current;
    if (el === null) return;
    const measure = () => setWidth(Math.max(240, Math.floor(el.clientWidth)));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="chart-frame" ref={frame}>
      {children(width)}
    </div>
  );
}
const M = { top: 12, right: 12, bottom: 34, left: 44 };

/** Acts over time as stacked columns, by outcome: acts per bucket on the y axis, the bucket's start on the x axis. */
function DecisionColumnsAt({
  W,
  buckets,
  what,
  testid,
}: {
  W: number;
  buckets: readonly SeriesBucket[];
  /** What is counted, in the plural: "writes". */
  what: string;
  testid?: string;
}) {
  if (buckets.length === 0)
    return (
      <p className="muted" data-testid={testid}>
        No {what} in what you may see yet.
      </p>
    );
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const ticks = niceTicks(max);
  const top = ticks.at(-1) ?? max;
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const band = iw / buckets.length;
  const bw = Math.max(1, Math.min(28, band * 0.72));
  const y = (v: number) => M.top + ih - (ih * v) / top;
  const every = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(iw / LABEL))));
  const total = buckets.reduce((a, b) => a + b.total, 0);
  return (
    <svg
      className="chart"
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      role="img"
      aria-label={`${what} over time: ${total} in ${buckets.length} buckets from ${buckets[0]?.label} to ${buckets.at(-1)?.label}`}
      data-testid={testid}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
          <text className="tick" x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      <text
        className="axis-label"
        x={12}
        y={M.top + ih / 2}
        transform={`rotate(-90 12 ${M.top + ih / 2})`}
        textAnchor="middle"
      >
        {what}
      </text>
      {buckets.map((b, i) => {
        const x = M.left + i * band + (band - bw) / 2;
        let base = 0;
        return (
          <g key={b.start} data-bucket={b.start}>
            <title>{`${b.label} UTC: ${OUTCOMES.map((k) => `${b[k]} ${OUTCOME_TEXT[k]}`).join(", ")}`}</title>
            {OUTCOMES.map((k) => {
              const v = b[k];
              if (v === 0) return null;
              const y0 = y(base + v);
              const h = y(base) - y0;
              base += v;
              return (
                <rect key={k} className={`seg-${k}`} x={x} y={y0} width={bw} height={h} rx={1} />
              );
            })}
            {i % every === 0 && (
              <text className="tick" x={x + bw / 2} y={H - M.bottom + 14} textAnchor="middle">
                {b.label}
              </text>
            )}
          </g>
        );
      })}
      <text className="axis-label" x={M.left + iw / 2} y={H - 4} textAnchor="middle">
        bucket start (UTC)
      </text>
    </svg>
  );
}

/** A line of a running total (the log's growth): events on the y axis. */
function GrowthLineAt({
  W,
  points,
  testid,
}: {
  W: number;
  points: readonly { label: string; total: number }[];
  testid?: string;
}) {
  if (points.length === 0) return <p className="muted">No events in what you may see yet.</p>;
  const max = Math.max(1, ...points.map((p) => p.total));
  const ticks = niceTicks(max);
  const top = ticks.at(-1) ?? max;
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const x = (i: number) => M.left + (points.length === 1 ? iw / 2 : (iw * i) / (points.length - 1));
  const y = (v: number) => M.top + ih - (ih * v) / top;
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.total).toFixed(1)}`)
    .join(" ");
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(iw / LABEL))));
  const last = points.at(-1);
  return (
    <svg
      className="chart"
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      role="img"
      aria-label={`Events you may see, cumulative: ${last?.total ?? 0} by ${last?.label ?? ""}`}
      data-testid={testid}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
          <text className="tick" x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      <text
        className="axis-label"
        x={12}
        y={M.top + ih / 2}
        transform={`rotate(-90 12 ${M.top + ih / 2})`}
        textAnchor="middle"
      >
        events, cumulative
      </text>
      <path className="line-accent" d={d} />
      {points.map((p, i) => (
        <g key={p.label}>
          <circle className="dot-accent" cx={x(i)} cy={y(p.total)} r={2.5}>
            <title>{`${p.label} UTC: ${p.total} events`}</title>
          </circle>
          {i % every === 0 && (
            <text className="tick" x={x(i)} y={H - M.bottom + 14} textAnchor="middle">
              {p.label}
            </text>
          )}
        </g>
      ))}
      {last !== undefined && (
        <text
          className="direct-label"
          x={x(points.length - 1) - 4}
          y={y(last.total) - 8}
          textAnchor="end"
        >
          {last.total}
        </text>
      )}
      <text className="axis-label" x={M.left + iw / 2} y={H - 4} textAnchor="middle">
        bucket start (UTC)
      </text>
    </svg>
  );
}

/**
 * A latency histogram: guards per fixed bucket, each bar labelled with its
 * upper bound in milliseconds, a dashed marker at each limit its percentiles
 * are judged against, and the bars above the last limit in another colour.
 */
function HistogramAt({
  W,
  bars,
  limits,
  title,
  testid,
}: {
  W: number;
  bars: readonly HistogramBar[];
  /** In rising order. */
  limits: readonly { ms: number; label: string }[];
  title: string;
  testid?: string;
}) {
  if (bars.length === 0) return <p className="muted">No guard recorded for {title} yet.</p>;
  const max = Math.max(1, ...bars.map((b) => b.count));
  const ticks = niceTicks(max);
  const top = ticks.at(-1) ?? max;
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const band = iw / bars.length;
  const bw = Math.max(2, band * 0.8);
  const y = (v: number) => M.top + ih - (ih * v) / top;
  // A limit's marker: at the right edge of the last bar whose upper bound is at most the limit.
  const edge = (ms: number) =>
    bars.reduce((k, b, i) => (b.upper !== null && b.upper <= ms ? i : k), -1);
  const last = limits.at(-1)?.ms;
  return (
    <svg
      className="chart"
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      role="img"
      aria-label={`${title}: ${bars.reduce((a, b) => a + b.count, 0)} guards over ${bars.length} buckets${limits.map((l) => `, ${l.label}`).join("")}`}
      data-testid={testid}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
          <text className="tick" x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      <text
        className="axis-label"
        x={12}
        y={M.top + ih / 2}
        transform={`rotate(-90 12 ${M.top + ih / 2})`}
        textAnchor="middle"
      >
        guards
      </text>
      {bars.map((b, i) => {
        const x = M.left + i * band + (band - bw) / 2;
        const over = last !== undefined && (b.upper === null || b.upper > last);
        return (
          <g key={b.label} data-upper={b.upper ?? undefined}>
            <title>{`${b.upper === null ? `above ${b.label.slice(1)}` : `up to ${b.label}`} ms: ${b.count} guards`}</title>
            <rect
              className={over ? "bar-over" : "bar-accent"}
              x={x}
              y={y(b.count)}
              width={bw}
              height={y(0) - y(b.count)}
              rx={1}
            />
            <text className="tick" x={x + bw / 2} y={H - M.bottom + 14} textAnchor="middle">
              {b.label}
            </text>
          </g>
        );
      })}
      {limits.map((l, i) => {
        const at = edge(l.ms);
        if (at < 0) return null;
        // At the right edge the label stands to the marker's left, inside the chart.
        const x = M.left + (at + 1) * band;
        const right = x > W - 130;
        return (
          <g key={l.label} data-limit={l.ms}>
            <line className="limit" x1={x} x2={x} y1={M.top} y2={M.top + ih} />
            <text
              className="direct-label"
              x={right ? x - 4 : x + 4}
              y={M.top + 10 + i * 14}
              textAnchor={right ? "end" : "start"}
            >
              {l.label}
            </text>
          </g>
        );
      })}
      <text className="axis-label" x={M.left + iw / 2} y={H - 4} textAnchor="middle">
        bucket upper bound (ms)
      </text>
    </svg>
  );
}

/** DecisionColumns, at the width of its frame. */
export function DecisionColumns(props: Omit<Parameters<typeof DecisionColumnsAt>[0], "W">) {
  return <Sized>{(w) => <DecisionColumnsAt {...props} W={w} />}</Sized>;
}

/** GrowthLine, at the width of its frame. */
export function GrowthLine(props: Omit<Parameters<typeof GrowthLineAt>[0], "W">) {
  return <Sized>{(w) => <GrowthLineAt {...props} W={w} />}</Sized>;
}

/** Histogram, at the width of its frame. */
export function Histogram(props: Omit<Parameters<typeof HistogramAt>[0], "W">) {
  return <Sized>{(w) => <HistogramAt {...props} W={w} />}</Sized>;
}
