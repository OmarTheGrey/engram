// The console's latency panel (card GV24): card GV23's recorded statistics
// against card GV2's proposed level (a 10 ms median and a 50 ms p99 for the
// served guard, each stage's median against its share), the stage histograms,
// the cold paths and the surfaces apart, the deadline counts (card GV7), the
// guards that released nothing, the background adoption, and the principal
// snapshot's hit rate (card GV4; card GV52's row 10). One limit per
// percentile, @engram/view's limitOf, judges the headline, the table and the
// histogram. It reads what the server recorded since it started (POST
// /guard/stats); it never runs a guard or times anything. The statistics are
// the operator's: a viewer the operator did not name is refused, and under
// responses.noninterference no one is answered, which the page says rather
// than showing zeros.
import {
  boundText,
  coldRows,
  deadlineLine,
  histogramBars,
  LATENCY_STAGES,
  type LatencyRow,
  latencyLimits,
  latencyRows,
  plainText,
  releasedLine,
  SERVICE_LEVEL,
  serviceLevel,
  snapshotLine,
  VERDICT_TEXT,
} from "@engram/view";
import { useEffect, useState } from "react";
import type { EngramClient, GuardStatsResponse } from "./api/index.ts";
import { Histogram, Stat } from "./console/charts.tsx";
import { type Column, DataTable } from "./console/DataTable.tsx";
import { useRefresh } from "./console/live.ts";
import { Load, type Loaded, Page, Panel, VerdictWord } from "./console/parts.tsx";
import { Time } from "./console/Time.tsx";
import { fetchGuardStats, loaded, OPERATOR } from "./govern-data.ts";

const percentile = (q: "p50" | "p99"): Column<LatencyRow>[] => [
  {
    key: q,
    header: `${q} bucket`,
    cell: (r) => r[q].text,
    value: (r) => r[q].text,
    align: "right",
    mono: true,
  },
  {
    key: `${q}-limit`,
    header: `${q} limit`,
    cell: (r) => (r[q].limit_ms === null ? "-" : `${r[q].limit_ms} ms`),
    value: (r) => r[q].limit_ms ?? -1,
    align: "right",
    mono: true,
  },
  {
    key: `${q}-verdict`,
    header: `${q} verdict`,
    cell: (r) => <VerdictWord verdict={r[q].verdict} />,
    value: (r) => r[q].verdict ?? "",
  },
];

const stageColumns: Column<LatencyRow>[] = [
  {
    key: "stage",
    header: "Stage",
    cell: (r) => r.stage,
    value: (r) => LATENCY_STAGES.indexOf(r.stage),
  },
  {
    key: "count",
    header: "Guards",
    cell: (r) => r.count,
    value: (r) => r.count,
    align: "right",
    mono: true,
  },
  ...percentile("p50"),
  ...percentile("p99"),
];

const tone = (v: string) =>
  v === "within" ? "allow" : v === "over" ? "deny" : v === "spans" ? "ask" : "neutral";

export function Latency({ client }: { client: EngramClient }) {
  const [stats, setStats] = useState<Loaded<GuardStatsResponse>>({ state: "loading" });
  const [stage, setStage] = useState<(typeof LATENCY_STAGES)[number]>("served");
  const refresh = useRefresh();
  useEffect(() => {
    let live = true;
    void refresh;
    void loaded(fetchGuardStats(client), OPERATOR).then((v) => live && setStats(v));
    return () => {
      live = false;
    };
  }, [client, refresh]);
  const limits = latencyLimits(stage);
  return (
    <Page
      title="Guard latency"
      summary={`How long a guard takes, against the service level: a median (p50) of ${SERVICE_LEVEL.p50_ms} ms and a slowest 1 in 100 (p99) of ${SERVICE_LEVEL.p99_ms} ms.`}
      about="Times the server recorded for the guards it answered since it started, in fixed buckets. Observed times, not the registered measurement; this page runs no guard and times nothing."
      routes={["POST /guard/stats"]}
      testid="latency"
    >
      <Load
        value={stats}
        what="the guard's statistics"
        next={{
          refused:
            "ask the operator to name you with --stats-reader, or read them in process (engram guard stats)",
          unanswered:
            "the operator reads them on a server without --noninterference (engram guard stats) or from the decision export",
        }}
        ready={(s) => {
          const level = serviceLevel(s);
          const rows = latencyRows(s);
          const h = s.warm.stages[stage];
          return (
            <>
              <div className="stats" data-testid="latency-level">
                <Stat
                  label={`Served median, against ${SERVICE_LEVEL.p50_ms} ms`}
                  value={level.p50.text}
                  sub={VERDICT_TEXT[level.p50.verdict]}
                  tone={tone(level.p50.verdict)}
                  testid="latency-p50"
                />
                <Stat
                  label={`Served p99, against ${SERVICE_LEVEL.p99_ms} ms`}
                  value={level.p99.text}
                  sub={
                    level.p99.verdict === "too_few"
                      ? "needs 100 warm guards"
                      : VERDICT_TEXT[level.p99.verdict]
                  }
                  tone={tone(level.p99.verdict)}
                  testid="latency-p99"
                />
                <Stat
                  label="Guards since start"
                  value={String(s.guards)}
                  sub={
                    <>
                      {s.warm.guards} warm, since <Time iso={s.since} stop />
                    </>
                  }
                />
                <Stat
                  label="Snapshot hit rate"
                  value={
                    s.snapshot?.hit_rate == null
                      ? "-"
                      : `${(100 * s.snapshot.hit_rate).toFixed(1)}%`
                  }
                  sub="reach served from a principal snapshot"
                  testid="latency-snapshot"
                />
                <Stat
                  label="Deadline misses"
                  value={
                    s.deadlines.miss_rate === null
                      ? "-"
                      : `${(100 * s.deadlines.miss_rate).toFixed(1)}%`
                  }
                  sub={`${s.deadlines.late} of ${s.deadlines.timed} timed guards with a deadline`}
                  tone={s.deadlines.late > 0 ? "warn" : "neutral"}
                />
              </div>
              <div className="panels">
                <Panel
                  title="Stages against their limits"
                  note="A stage's limit is its median's proposed share of the 50 ms; the served time has one for each percentile. A bucket that spans its limit cannot say."
                  wide
                  testid="latency-stages"
                >
                  <DataTable
                    rows={rows}
                    columns={stageColumns}
                    rowKey={(r) => r.stage}
                    label="guard stages"
                    testid="latency-stage-table"
                    filterable={false}
                  />
                </Panel>
                <Panel
                  title={`Time per guard, ${stage}`}
                  note={`Warm guards: p50 ${boundText(h.p50_ms)}, p99 ${boundText(h.p99_ms)}.`}
                  wide
                  testid="latency-histogram"
                >
                  <div className="form-row">
                    <label>
                      Stage
                      <select
                        value={stage}
                        onChange={(e) => setStage(e.target.value as typeof stage)}
                        data-testid="latency-stage"
                      >
                        {LATENCY_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>
                    {limits.length > 0 && (
                      <ul className="legend">
                        <li className="key-accent">at or under the {limits.at(-1)?.label}</li>
                        <li className="key-over">above it</li>
                      </ul>
                    )}
                  </div>
                  <Histogram
                    bars={histogramBars(
                      h.counts,
                      s.buckets_ms,
                      limits.map((l) => l.ms),
                    )}
                    limits={limits}
                    title={`${stage} time`}
                    testid="latency-histogram-chart"
                  />
                </Panel>
                <Panel
                  title="Cold paths, kept apart"
                  note="Never in the figures above."
                  testid="latency-cold"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Path</th>
                        <th scope="col" className="right">
                          Guards
                        </th>
                        <th scope="col" className="right">
                          Served p50
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {coldRows(s).map((c) => (
                        <tr key={c.path}>
                          <td>{c.path}</td>
                          <td className="right num">{c.guards}</td>
                          <td className="right num">{c.served}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Panel>
                <Panel title="Surfaces" testid="latency-surfaces">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Asked through</th>
                        <th scope="col" className="right">
                          Guards
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(s.surfaces).length === 0 ? (
                        <tr>
                          <td className="muted" colSpan={2}>
                            No guard yet.
                          </td>
                        </tr>
                      ) : (
                        Object.entries(s.surfaces).map(([k, n]) => (
                          <tr key={k}>
                            <td>{k.replace("_", " ")}</td>
                            <td className="right num">{n}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </Panel>
                <Panel
                  title="Released nothing, deadlines and freshness"
                  wide
                  testid="latency-released"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">What</th>
                        <th scope="col">Since the server started</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row">Released nothing</th>
                        <td data-testid="latency-released-line">{releasedLine(s)}</td>
                      </tr>
                      <tr>
                        <th scope="row">Deadlines</th>
                        <td data-testid="latency-deadlines">{deadlineLine(s)}</td>
                      </tr>
                      <tr>
                        <th scope="row">Principal snapshot</th>
                        <td data-testid="latency-snapshot-line">{snapshotLine(s)}</td>
                      </tr>
                      <tr>
                        <th scope="row">Background adoption</th>
                        <td>
                          {s.adoption === null
                            ? "None on this server."
                            : `${s.adoption.passes} passes, ${s.adoption.failures} failures${s.adoption.last_error === null ? "" : `, last error ${s.adoption.last_error}`}${s.adoption.stopped_hung ? ", stopped as hung" : ""}.`}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </Panel>
              </div>
              <details className="about">
                <summary>What these numbers are, and are not</summary>
                <ul className="notes">
                  {[...s.notes, ...(s.slo === undefined ? [] : [s.slo.what])].map((n) => (
                    <li key={n}>{plainText(n)}</li>
                  ))}
                </ul>
              </details>
            </>
          );
        }}
      />
    </Page>
  );
}
