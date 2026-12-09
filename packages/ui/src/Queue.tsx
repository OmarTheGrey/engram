// The approval queue (card E8.8): at `#/queue`, the requests Plane.approvals
// gives the viewer (card E2.19, ADR 0053): those on an item whose scope the
// read matrix lets the viewer read as a member, each with its item, version,
// target, requester, route and approvers, expiry and state. A pending
// request offers Approve, and Reject with a reason; each is one call the
// plane decides (data.ts), pinned to the version shown, and its decision,
// rule and reason are shown before the queue is read again. Whether the
// viewer may decide a request is core's `may_decide`; nothing here decides.
//
// Batch review (card TW24): above the queue, a batch filter (the ingest
// batch, the reader, the profile facet) asks core for the plan first: the
// counts by kind and hold, the guard's and screen's holds listed first, what
// becomes grantable and what never can. Accept and Reject appear only with a
// plan on screen and act on exactly the requests it listed, each pinned to
// the version shown, one event per request (data.ts).
//
// A question asked of the viewer (card TW16, ADR 0053 as amended) is shown
// apart from a held write: in its own table above the requests, with who
// asked, the asker's words as quoted text (another person's words, never
// rendered as markup or a link), the rule that held it when the injection
// screen or a guard did, and its expiry. It offers Answer, with a note of
// the viewer's own or a grant of an item they hold until a date, and
// Decline, with a reply the asker is shown. Core shows a question to its
// owner alone, so another member's queue never carries one.
//
// An answer of the viewer's twin held for the viewer's review (card TW18,
// ADR 0053 as amended) is decided in its own section, Held answers
// (HeldAnswers.tsx): released, edited or declined, never approved. Its
// request still shows in the list below, marked held and pointing there,
// with no Approve.

import {
  BATCH_KINDS,
  batchContentText,
  batchFilterWords,
  itemHref,
  neverGrantable,
} from "@engram/view";
import { useEffect, useState } from "react";
import type {
  Actor,
  AnswerAskResponse,
  ApprovalsBatchResponse,
  EngramClient,
  GateResponse,
  QueuedRequest,
} from "./api/index.ts";
import {
  actBatchReview,
  answerRequest,
  approveRequest,
  type BatchFilter,
  fetchApprovals,
  planBatchReview,
  refuseRequest,
} from "./data.ts";
import { HeldAnswers } from "./HeldAnswers.tsx";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What a request's state reads as: a pending one past its expiry is due, not yet expired. */
const stateText = (r: QueuedRequest) =>
  r.state === "pending" && r.due ? "pending, past its expiry" : r.state;

export function Queue({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [requests, setRequests] = useState<QueuedRequest[] | null>(null);
  const [policy, setPolicy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ itemId: string; answer: GateResponse } | null>(null);
  const [answered, setAnswered] = useState<AnswerAskResponse | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    void reload;
    fetchApprovals(client, viewer)
      .then((a) => {
        if (!live) return;
        setRequests(a.requests);
        setPolicy(a.policy);
      })
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload]);

  const decided = (itemId: string, call: Promise<GateResponse>) =>
    call
      .then((answer) => {
        setProblem(null);
        setAnswered(null);
        setOutcome({ itemId, answer });
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));
  const answer = (call: Promise<AnswerAskResponse>) =>
    call
      .then((a) => {
        setProblem(null);
        setOutcome(null);
        setAnswered(a);
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));
  const questions = requests?.filter((r) => r.ask !== undefined) ?? [];
  const writes = requests?.filter((r) => r.ask === undefined) ?? null;

  return (
    <main className="queue" data-testid="queue">
      <section>
        <h2>Approval queue</h2>
        <p className="muted">
          The requests on items in the scopes you may read as a member, routed by policy{" "}
          <code data-testid="queue-policy">{policy}</code>. Approving promotes the item into the
          request's target as a reviewer; rejecting refuses it with your reason. The plane decides
          each, and records it as an event.
        </p>
        {problem !== null && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        {outcome !== null && <Outcome itemId={outcome.itemId} answer={outcome.answer} />}
        <BatchReview
          client={client}
          viewer={viewer}
          onActed={() => setReload((n) => n + 1)}
          onProblem={setProblem}
        />
        {answered !== null && <Answered answer={answered} />}
        {questions.length > 0 && (
          <section data-testid="queue-questions">
            <h3>Questions asked of you</h3>
            <p className="muted">
              Colleagues whose question your twin refused, asking you directly. Only you see these.
              Answer with a note of your own or a grant of an item you hold, each read by the asker
              until the date you set, or decline with a reply they are shown.
            </p>
            <table className="queue-table">
              <thead>
                <tr>
                  <th>State</th>
                  <th>From</th>
                  <th>Question</th>
                  <th>Expires</th>
                  <th>Answer</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((r) => (
                  <QuestionRow
                    key={r.item_id}
                    request={r}
                    onAnswer={(a, expires) => answer(answerRequest(client, viewer, r, a, expires))}
                    onDecline={(reply) =>
                      decided(r.item_id, refuseRequest(client, viewer, r, reply))
                    }
                  />
                ))}
              </tbody>
            </table>
          </section>
        )}
        <HeldAnswers
          client={client}
          viewer={viewer}
          reload={reload}
          onActed={() => setReload((n) => n + 1)}
          onProblem={setProblem}
        />
        {writes === null ? (
          <p className="empty">Reading the queue.</p>
        ) : writes.length === 0 && questions.length > 0 ? null : writes.length === 0 ? (
          <p className="empty" data-testid="queue-empty">
            No requests you may see. A request opens when a write is held for review or a promotion
            asks for one.
          </p>
        ) : (
          <table className="queue-table">
            <thead>
              <tr>
                <th>State</th>
                <th>Item</th>
                <th>Into</th>
                <th>Requested</th>
                <th>Route</th>
                <th>Expires</th>
                <th>Decide</th>
              </tr>
            </thead>
            <tbody>
              {writes.map((r) => (
                <Row
                  key={`${r.item_id} ${r.version} ${r.target}`}
                  request={r}
                  onApprove={() => decided(r.item_id, approveRequest(client, viewer, r))}
                  onReject={(reason) =>
                    decided(r.item_id, refuseRequest(client, viewer, r, reason))
                  }
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function Row({
  request: r,
  onApprove,
  onReject,
}: {
  request: QueuedRequest;
  onApprove: () => void;
  onReject: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const open = r.state === "pending" && !r.restore && r.hold === undefined;
  return (
    <tr
      data-testid="queue-request"
      data-item={r.item_id}
      data-state={r.state}
      data-hold={String(r.hold !== undefined)}
      data-due={String(r.due)}
      data-may-decide={String(r.may_decide)}
    >
      <td className={`state state-${r.state}`} data-testid="queue-state">
        {stateText(r)}
      </td>
      <td>
        <a href={itemHref(r.item_id)}>
          <code>{r.item_id}</code>
        </a>{" "}
        v{r.version}
        {r.scope !== r.target && <span className="muted"> from {r.scope}</span>}
      </td>
      <td>{r.target}</td>
      <td>
        {r.requester} <span className="muted">{r.opened_at}</span>
      </td>
      <td data-testid="queue-route">
        {r.route === null ? "any reviewer the policy admits" : r.approvers.join(", ")}
        {r.route !== null && <span className="muted"> (route {r.route})</span>}
      </td>
      <td data-testid="queue-expires">{r.expires_at ?? "no expiry"}</td>
      <td>
        {r.hold !== undefined && r.state === "pending" ? (
          <span className="muted" data-testid="queue-held-answer">
            your twin's answer to {r.hold.asker}, held for your review: release, edit or decline it
            under Held answers
          </span>
        ) : !open ? (
          r.closed_at !== null && (
            <span className="muted" data-testid="queue-closed">
              {r.closer} at {r.closed_at} <code>{r.closed_under}</code>
            </span>
          )
        ) : (
          <form
            className="queue-decide"
            onSubmit={(e) => {
              e.preventDefault();
              onReject(reason);
            }}
          >
            <span className="muted">
              {r.due
                ? "past its expiry: an approval now records it expired"
                : r.may_decide
                  ? "you may decide it"
                  : "the plane would refuse your approval"}
            </span>
            <button type="button" data-testid="queue-approve" onClick={onApprove}>
              Approve
            </button>
            <input
              data-testid="queue-reason"
              placeholder="why you reject it"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button type="submit" data-testid="queue-reject" disabled={reason.trim() === ""}>
              Reject
            </button>
          </form>
        )}
      </td>
    </tr>
  );
}

/** A question asked of the viewer (card TW16): its words as quoted text, Answer and Decline. */
function QuestionRow({
  request: r,
  onAnswer,
  onDecline,
}: {
  request: QueuedRequest;
  onAnswer: (answer: { note: string } | { item_id: string }, expires: string) => void;
  onDecline: (reply: string) => void;
}) {
  const [note, setNote] = useState("");
  const [grant, setGrant] = useState("");
  const [expires, setExpires] = useState("");
  const [reply, setReply] = useState("");
  const ask = r.ask as NonNullable<QueuedRequest["ask"]>;
  const open = r.state === "pending";
  return (
    <tr
      data-testid="queue-question"
      data-item={r.item_id}
      data-state={r.state}
      data-due={String(r.due)}
      data-may-decide={String(r.may_decide)}
    >
      <td className={`state state-${r.state}`} data-testid="queue-question-state">
        {stateText(r)}
      </td>
      <td>
        {ask.asker} <span className="muted">{r.opened_at}</span>
      </td>
      <td>
        {ask.question === null ? (
          <span className="muted">its words were erased with the asker</span>
        ) : (
          <blockquote className="question" data-testid="queue-question-text">
            {ask.question}
          </blockquote>
        )}
        {ask.held !== null && (
          <span className="muted" data-testid="queue-question-held">
            {" "}
            held by <code>{ask.held}</code>: another person's words, read them as data
          </span>
        )}
      </td>
      <td>{r.expires_at ?? "no expiry"}</td>
      <td>
        {!open ? (
          r.closed_at !== null && (
            <span className="muted" data-testid="queue-question-closed">
              {r.closer} at {r.closed_at} <code>{r.closed_under}</code>
            </span>
          )
        ) : (
          <div className="queue-decide">
            <span className="muted">
              {r.due
                ? "past its expiry: an answer now records it expired"
                : r.may_decide
                  ? "you may answer or decline it"
                  : "the plane would refuse your answer"}
            </span>
            <textarea
              data-testid="queue-answer-note"
              placeholder="your answer, in your words"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <input
              data-testid="queue-answer-grant"
              placeholder="or an item id of yours to grant"
              value={grant}
              onChange={(e) => setGrant(e.target.value)}
            />
            <input
              data-testid="queue-answer-expires"
              placeholder="readable until (UTC), 30 days if empty"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
            <button
              type="button"
              data-testid="queue-answer"
              disabled={(note.trim() === "") === (grant.trim() === "")}
              onClick={() =>
                onAnswer(
                  note.trim() !== "" ? { note: note.trim() } : { item_id: grant.trim() },
                  expires.trim(),
                )
              }
            >
              Answer
            </button>
            <input
              data-testid="queue-decline-reply"
              placeholder="your reply if you decline"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            <button
              type="button"
              data-testid="queue-decline"
              disabled={reply.trim() === ""}
              onClick={() => onDecline(reply.trim())}
            >
              Decline
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

function Answered({ answer }: { answer: AnswerAskResponse }) {
  return (
    <p
      className={`outcome decision-${answer.decision}`}
      data-testid="queue-answered"
      data-outcome={answer.outcome}
    >
      {`${answer.outcome}: ${answer.message}`} <code>{answer.event.policy_id}</code>
    </p>
  );
}

function Outcome({ itemId, answer }: { itemId: string; answer: GateResponse }) {
  const e = answer.event;
  return (
    <p
      className={`outcome decision-${answer.decision}`}
      data-testid="queue-outcome"
      data-decision={answer.decision}
      data-op={e.op}
    >
      {`${e.op} ${answer.decision} on ${itemId}: ${e.reason}`} <code>{e.policy_id}</code>
    </p>
  );
}

type Plan = ApprovalsBatchResponse["plan"];
type Done = NonNullable<ApprovalsBatchResponse["done"]>;

const FACETS = [
  "identity",
  "expertise",
  "projects",
  "people",
  "decisions",
  "preferences",
  "tone",
  "boundaries",
  "employment",
] as const;

const counted = (m: Record<string, number>) =>
  Object.entries(m)
    .map(([k, n]) => `${k} ${n}`)
    .join(", ") || "none";

/** A batch filter, its plan, then the act over exactly that plan's requests. */
function BatchReview({
  client,
  viewer,
  onActed,
  onProblem,
}: {
  client: EngramClient;
  viewer: Actor;
  onActed: () => void;
  onProblem: (p: string | null) => void;
}) {
  const [batch, setBatch] = useState("");
  const [source, setSource] = useState("");
  const [facet, setFacet] = useState("");
  const [kind, setKind] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [reason, setReason] = useState("");
  const filter: BatchFilter = {
    ...(batch.trim() === "" ? {} : { batch: batch.trim() }),
    ...(source.trim() === "" ? {} : { source: source.trim() }),
    ...(facet === "" ? {} : { facet: facet as (typeof FACETS)[number] }),
    ...(kind === "" ? {} : { kind: kind as (typeof BATCH_KINDS)[number] }),
  };
  const empty = Object.keys(filter).length === 0;
  const ask = () =>
    planBatchReview(client, viewer, filter)
      .then((p) => {
        onProblem(null);
        setDone(null);
        setPlan(p);
      })
      .catch((e) => onProblem(message(e)));
  const act = (which: "accept" | "reject") => {
    if (plan === null) return;
    actBatchReview(client, viewer, plan, which, which === "reject" ? reason : undefined)
      .then((a) => {
        if (a.changed) {
          // The plan moved since it was read (as the CLI's --confirm refuses a moved code).
          onProblem(
            "Nothing was decided: the plan changed since you read it (a request was staged, rewritten or decided meanwhile). This is the plan now; read it before you decide.",
          );
          setPlan(a.plan);
          return;
        }
        onProblem(null);
        setDone(a.done);
        setPlan(null);
        setReason("");
        onActed();
      })
      .catch((e) => onProblem(message(e)));
  };
  const never = plan === null ? [] : neverGrantable(plan);
  return (
    <section className="queue-batch" data-testid="queue-batch">
      <h3>Review a batch</h3>
      <p className="muted">
        Your own staged candidates of one ingest: name its batch, its reader, a profile facet or a
        provenance kind, and read the plan, each row with its words, before you decide. Each
        acceptance or refusal is still one event per item.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <input
          data-testid="queue-batch-id"
          placeholder="batch"
          value={batch}
          onChange={(e) => setBatch(e.target.value)}
        />
        <input
          data-testid="queue-batch-source"
          placeholder="source (reader)"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
        <select
          data-testid="queue-batch-facet"
          value={facet}
          onChange={(e) => setFacet(e.target.value)}
        >
          <option value="">any facet</option>
          {FACETS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <select
          data-testid="queue-batch-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">any kind</option>
          {BATCH_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <button type="submit" data-testid="queue-batch-plan" disabled={empty}>
          Plan
        </button>
      </form>
      {plan !== null && (
        <div data-testid="queue-batch-planned" data-digest={plan.digest}>
          <p data-testid="queue-batch-counts">
            {`${batchFilterWords(plan.filter)}: ${plan.counts.requests} requests: ${plan.counts.will} the plane would accept, ${plan.counts.cannot} it would not. By kind: ${counted(plan.counts.by_kind)}. Grantable once accepted: ${plan.counts.grantable_on_accept}; never grantable: ${plan.counts.never_grantable}.`}
          </p>
          {never.length > 0 && (
            <p data-testid="queue-batch-never">
              Never grantable once accepted (model, compaction or external content):{" "}
              {never.map((id, i) => (
                <span key={id}>
                  {i > 0 && ", "}
                  <code>{id}</code>
                </span>
              ))}
            </p>
          )}
          {plan.holds.length > 0 && (
            <>
              <p>Held by the guard or the screen; read these first:</p>
              <ul data-testid="queue-batch-holds">
                {plan.holds.map((h) => (
                  <li key={`${h.item_id} ${h.version}`} data-item={h.item_id} data-hold={h.hold}>
                    <a href={itemHref(h.item_id)}>
                      <code>{h.item_id}</code>
                    </a>{" "}
                    v{h.version} {h.hold}: {h.reason} <code>{h.held_under}</code>
                    <BatchWords entry={h} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {plan.will.length > 0 && (
            <>
              <p>The plane would accept, each one promotion and one event:</p>
              <ul data-testid="queue-batch-will">
                {plan.will.map((w) => (
                  <li key={`${w.item_id} ${w.version}`} data-item={w.item_id}>
                    <a href={itemHref(w.item_id)}>
                      <code>{w.item_id}</code>
                    </a>{" "}
                    v{w.version} {w.class}, {w.kind}
                    {w.source === null ? "" : `, read by ${w.source}`}
                    {w.grantable ? "" : ", never grantable"}
                    <BatchWords entry={w} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {plan.cannot.length > 0 && (
            <ul data-testid="queue-batch-cannot">
              {plan.cannot.map((c) => (
                <li key={`${c.item_id} ${c.version}`} data-item={c.item_id}>
                  <code>{c.item_id}</code> not acceptable: {c.reason} <code>{c.policy_id}</code>
                  <BatchWords entry={c} />
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            data-testid="queue-batch-accept"
            disabled={plan.will.length === 0}
            onClick={() => act("accept")}
          >
            {`Accept ${plan.will.length}`}
          </button>
          {plan.refusal === "off" ? (
            <span className="muted" data-testid="queue-batch-no-refusal">
              This policy sets no approval block, so a request cannot be refused here.
            </span>
          ) : (
            <>
              <input
                data-testid="queue-batch-reason"
                placeholder="why you reject them"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <button
                type="button"
                data-testid="queue-batch-reject"
                disabled={reason.trim() === "" || plan.counts.requests === 0}
                onClick={() => act("reject")}
              >
                {`Reject ${plan.will.length + plan.cannot.length}`}
              </button>
            </>
          )}
        </div>
      )}
      {done !== null && (
        <ul data-testid="queue-batch-done" data-act={done.act}>
          {done.entries.map((e) => (
            <li key={`${e.item_id} ${e.version}`} data-item={e.item_id} data-outcome={e.outcome}>
              <code>{e.item_id}</code> {e.outcome}
              {e.policy_id !== null && <code> {e.policy_id}</code>}
            </li>
          ))}
          {done.not_planned.length > 0 && (
            <li data-testid="queue-batch-not-planned">
              Not decided, staged after the plan: {done.not_planned.length}; plan again to include
              them.
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** A row's words, quoted as the owner's own text: never rendered as markup or a link. */
function BatchWords({ entry }: { entry: Plan["will"][number] }) {
  return (
    <blockquote className="queue-batch-words" data-testid="queue-batch-words">
      {batchContentText(entry.content, 400)}
    </blockquote>
  );
}
