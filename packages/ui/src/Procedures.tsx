// The Procedures screens (card E9.6): at `#/procedures`, the procedural
// candidates core's procedureQueue gives the viewer (those in a scope the
// read matrix lets the viewer read as a member), each with the validation
// record the log holds for it (the counts and replay sha256 of its last
// presentation), the safety scan's verdict (card D5), drift (card D4) and its
// approval request (card E2.19); admitted and retired procedures below. At
// `#/procedures/<id>`, one procedure: its SKILL.md and the sessions it was
// induced from, every admission and drift event on it, and the admission:
// the reviewer brings the replay file the runner recorded, the plane counts
// it and says what the gate would decide (POST /procedures/check, no event),
// and Admit presents it to Plane.promote (POST /procedures/admit), whose
// decision, rule and reason are shown. Reject is the approval queue's refusal
// where the viewer may decide the request; otherwise the procedure stays a
// candidate and nothing is written. Every call goes through data.ts; the
// labels are @engram/view's; nothing here decides.

import {
  admissionText,
  checkText,
  driftText,
  findingText,
  itemHref,
  lastRecord,
  PROCEDURES_HASH,
  type ProceduresRoute,
  parseReplay,
  procedureGroups,
  procedureHref,
  procedureLabel,
  procedureState,
  REPLAY_TRUST_NOTE,
  recordText,
  reward,
  scanText,
  taskRows,
} from "@engram/view";
import { useEffect, useState } from "react";
import type {
  Actor,
  EngramClient,
  GateResponse,
  ProcedureCheck,
  ProcedureEntry,
  ProceduresResponse,
  Replay,
} from "./api/index.ts";
import { useClearOnRefresh, useLatest, useRefresh } from "./console/live.ts";
import { Waiting } from "./console/parts.tsx";
import { Time, Timed } from "./console/Time.tsx";
import { admitProcedure, checkReplay, fetchProcedures, refuseRequest } from "./data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Outcome = { itemId: string; answer: GateResponse };

export function Procedures({
  client,
  viewer,
  route,
}: {
  client: EngramClient;
  viewer: Actor;
  route: ProceduresRoute;
}) {
  const [queue, setQueue] = useState<ProceduresResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reload, setReload] = useState(0);
  const refresh = useRefresh();
  useClearOnRefresh(setProblem);

  useEffect(() => {
    let live = true;
    void reload;
    void refresh;
    fetchProcedures(client, viewer)
      .then((q) => {
        if (!live) return;
        setProblem(null);
        setQueue(q);
      })
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload, refresh]);

  const decided = (itemId: string, call: Promise<GateResponse>) =>
    call
      .then((answer) => {
        setProblem(null);
        setOutcome({ itemId, answer });
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));

  const chosen =
    route.page === "queue" ? undefined : queue?.procedures.find((e) => e.item.id === route.itemId);
  return (
    <div className="procedures" data-testid="procedures">
      {/* One heading over every state, so the focus a menu gave it stays when the answer comes. */}
      <h1>{chosen === undefined ? "Procedures" : procedureLabel(chosen)}</h1>
      {problem !== null && (
        <p className="error" role="alert" data-testid="procedures-problem">
          {problem}
        </p>
      )}
      {outcome !== null && <OutcomeLine outcome={outcome} />}
      {queue === null ? (
        <Waiting what="the procedures" failed={problem !== null} />
      ) : route.page === "queue" ? (
        <Queue queue={queue} />
      ) : (
        <ProcedurePage
          key={`${viewer.id} ${route.itemId}`}
          client={client}
          viewer={viewer}
          queue={queue}
          itemId={route.itemId}
          onAdmit={(entry, replay, release) =>
            decided(entry.item.id, admitProcedure(client, viewer, entry, replay, release))
          }
          onReject={(entry, reason) =>
            entry.request !== null &&
            decided(entry.item.id, refuseRequest(client, viewer, entry.request, reason))
          }
        />
      )}
    </div>
  );
}

function OutcomeLine({ outcome: { itemId, answer } }: { outcome: Outcome }) {
  const e = answer.event;
  return (
    <p
      className={`outcome decision-${answer.decision}`}
      role="status"
      data-testid="procedure-outcome"
      data-item={itemId}
      data-op={e.op}
      data-decision={answer.decision}
      data-policy={e.policy_id}
      data-event={e.id}
    >
      <span className={`decision ${answer.decision}`}>{answer.decision}</span>{" "}
      {`${e.op} on ${itemId}: `}
      <span data-testid="procedure-outcome-reason" data-recorded="">
        {e.reason}
      </span>{" "}
      <code>{e.policy_id}</code>
    </p>
  );
}

function Queue({ queue }: { queue: ProceduresResponse }) {
  const { candidates, others } = procedureGroups(queue.procedures);
  return (
    <section>
      <p className="muted">
        Procedural memories (Distill) in the scopes you may read as a member, judged under policy{" "}
        <code data-testid="procedures-policy">{queue.policy}</code>. A candidate is admitted only
        when a replay on tasks it was not induced from passes {queue.rule.replay_k} of{" "}
        {queue.rule.replay_n}. The validation record shown is what the log records of its last
        presentation.
      </p>
      <h3>Candidates</h3>
      {candidates.length === 0 ? (
        <p className="empty" data-testid="procedures-empty">
          No candidate you may see. A candidate appears when a distiller writes one into a scope you
          are a member of.
        </p>
      ) : (
        <ProcedureTable entries={candidates} rule={queue.rule} testId="procedures-queue" />
      )}
      {others.length > 0 && (
        <>
          <h3>Admitted and retired</h3>
          <ProcedureTable entries={others} rule={queue.rule} testId="procedures-others" />
        </>
      )}
    </section>
  );
}

function ProcedureTable({
  entries,
  rule,
  testId,
}: {
  entries: ProcedureEntry[];
  rule: ProceduresResponse["rule"];
  testId: string;
}) {
  return (
    <table className="procedures-table" data-testid={testId}>
      <caption className="muted">
        Each procedure, its state and scope, what it was induced from, the validation record the log
        holds, the safety scan and its approval request.
      </caption>
      <thead>
        <tr>
          <th>Procedure</th>
          <th>State</th>
          <th>Scope</th>
          <th>Induced from</th>
          <th>Validation record</th>
          <th>Safety scan</th>
          <th>Request</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((e) => {
          const last = lastRecord(e);
          return (
            <tr
              key={e.item.id}
              data-testid="procedure"
              data-item={e.item.id}
              data-status={e.item.status}
              data-k={last?.record?.k ?? ""}
            >
              <td>
                <a href={procedureHref(e.item.id)} data-testid="procedure-open">
                  {procedureLabel(e)}
                </a>
                <div className="muted">
                  <code>{e.item.id}</code> v{e.item.version}
                </div>
              </td>
              <td>{procedureState(e)}</td>
              <td>{e.item.scope}</td>
              <td>
                {e.induction === null
                  ? "no recorded session"
                  : `${e.induction.sessions.length} session${e.induction.sessions.length === 1 ? "" : "s"} (${e.induction.method})`}
              </td>
              <td data-testid="procedure-record">{recordText(last, rule)}</td>
              <td>{scanText(e.scan)}</td>
              <td>
                {e.request === null
                  ? "none"
                  : `${e.request.state}${e.request.route === null ? "" : `, routed to ${e.request.approvers.join(", ")}`}`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ProcedurePage({
  client,
  viewer,
  queue,
  itemId,
  onAdmit,
  onReject,
}: {
  client: EngramClient;
  viewer: Actor;
  queue: ProceduresResponse;
  itemId: string;
  onAdmit: (entry: ProcedureEntry, replay: Replay, release?: string) => void;
  onReject: (entry: ProcedureEntry, reason: string) => void;
}) {
  const entry = queue.procedures.find((e) => e.item.id === itemId);
  if (entry === undefined)
    return (
      <section>
        <p className="empty" data-testid="procedure-missing">
          No procedure you may see has this id.
        </p>
        <p>
          <a href={PROCEDURES_HASH}>Back to the procedures</a>
        </p>
      </section>
    );
  const item = entry.item;
  return (
    <section className="procedure" data-testid="procedure-page" data-item={item.id}>
      <p>
        <a href={PROCEDURES_HASH} data-testid="procedures-back">
          Back to the procedures
        </a>
      </p>
      {entry.description !== null && <p>{entry.description}</p>}
      <dl>
        <dt>item</dt>
        <dd>
          <a href={itemHref(item.id)}>
            <code>{item.id}</code>
          </a>{" "}
          version {item.version}
        </dd>
        <dt>state</dt>
        <dd data-testid="procedure-state">{procedureState(entry)}</dd>
        <dt>scope</dt>
        <dd>{item.scope}</dd>
        <dt>owner</dt>
        <dd>{item.owner}</dd>
        <dt>provenance</dt>
        <dd>
          {item.provenance.kind}, <code>{item.provenance.ref}</code>
        </dd>
        <dt>safety scan</dt>
        <dd data-testid="procedure-scan">{scanText(entry.scan)}</dd>
        <dt>drift</dt>
        <dd data-testid="procedure-drift">
          <Timed text={driftText(entry)} />
        </dd>
      </dl>
      {entry.scan.findings !== null && entry.scan.findings.length > 0 && (
        <ul>
          {entry.scan.findings.map((f) => (
            <li key={`${f.rule} ${f.field} ${f.start}`}>{findingText(f)}</li>
          ))}
        </ul>
      )}
      <h3>The procedure</h3>
      {entry.skill_md === null ? (
        <p className="muted" data-testid="procedure-withheld">
          Its content does not make a well-formed SKILL.md.
        </p>
      ) : (
        <pre className="skill" data-testid="procedure-skill">
          {entry.skill_md}
        </pre>
      )}
      <h3>Induced from</h3>
      {entry.induction === null ? (
        <p className="muted">No recorded session: its provenance names no distill run.</p>
      ) : (
        <>
          <p className="muted">
            Method {entry.induction.method}. A replay runs on none of these sessions' tasks.
          </p>
          <ul>
            {entry.induction.sessions.map((s) => (
              <li key={s.id} data-testid="procedure-session" data-task={s.task ?? ""}>
                session <code>{s.id}</code>
                {s.task === null
                  ? ", a task the plane's session index does not name"
                  : `, task ${s.task}`}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>What the log records</h3>
      {entry.presentations.length === 0 ? (
        <p className="muted" data-testid="procedure-no-presentation">
          No replay has been presented for it. {recordText(null, queue.rule)}.
        </p>
      ) : (
        <table className="presentations">
          <caption className="muted">
            Every admission and drift event on it, as the log records them.
          </caption>
          <thead>
            <tr>
              <th>When (UTC)</th>
              <th>Who</th>
              <th>Decision</th>
              <th>Record</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {entry.presentations.map((p) => (
              <tr
                key={p.event_id}
                data-testid="procedure-presentation"
                data-op={p.op}
                data-decision={p.decision}
                data-policy={p.policy_id}
              >
                <td>
                  <Time iso={p.ts} zoned />
                </td>
                <td>{p.actor}</td>
                <td>
                  {p.op} <span className={`decision ${p.decision}`}>{p.decision}</span>
                  <div>
                    <code>{p.policy_id}</code>
                  </div>
                </td>
                <td>
                  {p.record === null || p.record.k === null
                    ? "-"
                    : `${p.record.k} of ${p.record.n}`}
                </td>
                <td className="reason" data-recorded="">
                  {p.reason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {entry.request !== null && (
        <p data-testid="procedure-request">
          Approval request on version {entry.request.version}: {entry.request.state}
          {entry.request.route === null
            ? ", for any reviewer the policy admits"
            : `, routed to ${entry.request.approvers.join(", ")}`}
          {entry.request.expires_at !== null && (
            <>
              , expiring <Time iso={entry.request.expires_at} />
            </>
          )}
          .
        </p>
      )}
      {item.status === "candidate" && (
        <Admission
          client={client}
          viewer={viewer}
          entry={entry}
          onAdmit={onAdmit}
          onReject={onReject}
        />
      )}
    </section>
  );
}

function Admission({
  client,
  viewer,
  entry,
  onAdmit,
  onReject,
}: {
  client: EngramClient;
  viewer: Actor;
  entry: ProcedureEntry;
  onAdmit: (entry: ProcedureEntry, replay: Replay, release?: string) => void;
  onReject: (entry: ProcedureEntry, reason: string) => void;
}) {
  const [replay, setReplay] = useState<Replay | null>(null);
  const [check, setCheck] = useState<ProcedureCheck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [release, setRelease] = useState("");
  const [reason, setReason] = useState("");
  const request = entry.request;
  const mayReject = request !== null && request.state === "pending" && request.may_decide;

  const latest = useLatest();
  const load = async (file: File | undefined) => {
    // The check of a file chosen before never lands under the one chosen since.
    const newest = latest();
    setCheck(null);
    setReplay(null);
    if (file === undefined) return;
    const parsed = parseReplay(await file.text());
    if (!newest()) return;
    if (typeof parsed === "string") return setProblem(parsed);
    setProblem(null);
    setReplay(parsed);
    checkReplay(client, viewer, entry, parsed)
      .then((c) => newest() && setCheck(c))
      .catch((e) => newest() && setProblem(message(e)));
  };

  return (
    <section className="admission" data-testid="procedure-admission">
      <h3>Admit, reject, or leave it a candidate</h3>
      <p className="muted">
        {entry.review
          ? `You do not own it: you present its replay as a reviewer, and the approval route for ${entry.item.scope} decides whether you may.`
          : "You own it: you present its replay as the person who ran it."}{" "}
        Load the replay file the runner recorded for it. Leaving it a candidate writes nothing.
      </p>
      <label>
        Replay file
        <input
          type="file"
          accept="application/json,.json"
          data-testid="replay-file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Cleared, so choosing the same file again reads it again (review E9.6-11).
            e.target.value = "";
            void load(file);
          }}
        />
      </label>
      {problem !== null && (
        <p className="error" role="alert" data-testid="replay-problem">
          {problem}
        </p>
      )}
      {check !== null && (
        <div
          data-testid="replay-check"
          data-k={check.record?.k ?? ""}
          data-n={check.record?.n ?? ""}
        >
          <p data-testid="replay-summary">{checkText(check)}.</p>
          <p className="muted" data-testid="replay-trust">
            {REPLAY_TRUST_NOTE}
          </p>
          <p className="muted" data-testid="replay-judged">
            Replay <code>{check.replay_sha256}</code>
            {check.judged_by.length === 0
              ? ": no event in the log names it yet."
              : `: the log already judged it, in event${check.judged_by.length === 1 ? "" : "s"} ${check.judged_by.join(", ")}.`}
          </p>
          <table className="replay-table">
            <caption className="muted">
              The replay's held-out tasks, as the plane scored them.
            </caption>
            <thead>
              <tr>
                <th>Held-out task</th>
                <th>Rewards without, with (per seed)</th>
                <th>Mean without</th>
                <th>Mean with</th>
                <th>Passes</th>
              </tr>
            </thead>
            <tbody>
              {taskRows(check).map((t) => (
                <tr
                  key={t.task}
                  data-testid="replay-task"
                  data-task={t.task}
                  data-passed={String(t.passed)}
                >
                  <td>{t.task}</td>
                  <td>
                    {t.seeds
                      .map((s) => `seed ${s.seed}: ${reward(s.without)}, ${reward(s.with)}`)
                      .join("; ")}
                  </td>
                  <td>{reward(t.without)}</td>
                  <td>{reward(t.with)}</td>
                  <td>{t.passed ? "yes" : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p
            data-testid="replay-decision"
            data-decision={check.decision.decision}
            data-policy={check.decision.policy_id}
          >
            The promotion gate would now:{" "}
            <span className={`decision ${check.decision.decision}`}>{check.decision.decision}</span>{" "}
            <code>{check.decision.policy_id}</code>: <Timed text={check.decision.reason} />
          </p>
          <p
            data-testid="replay-admission"
            data-admitted={String(check.admission.admitted)}
            data-held-for={check.admission.held_for ?? ""}
          >
            {admissionText(check)}.
          </p>
        </div>
      )}
      {entry.scan.holds === true && (
        <label>
          Release reason (the safety scan holds it)
          <input
            data-testid="replay-release"
            value={release}
            onChange={(e) => setRelease(e.target.value)}
          />
        </label>
      )}
      <p>
        <button
          type="button"
          data-testid="procedure-admit"
          disabled={replay === null}
          onClick={() => replay !== null && onAdmit(entry, replay, release)}
        >
          Admit with this replay
        </button>{" "}
        <span className="muted">The plane decides, and records it as one promote event.</span>
      </p>
      {mayReject ? (
        <form
          className="queue-decide"
          onSubmit={(e) => {
            e.preventDefault();
            onReject(entry, reason);
          }}
        >
          <label>
            Why you reject it
            <input
              data-testid="procedure-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button type="submit" data-testid="procedure-reject" disabled={reason.trim() === ""}>
            Reject
          </button>
        </form>
      ) : (
        <p className="muted" data-testid="procedure-no-reject">
          Rejecting is an approver's refusal of its request, which you may not give here:
          {request === null
            ? " it has no request."
            : " its request is closed, or the policy does not let you decide it."}
        </p>
      )}
    </section>
  );
}
