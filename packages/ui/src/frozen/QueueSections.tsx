// The approval queue's sections for the frozen products, in the build their
// own tests run on (types.ts):
//
// A question asked of the viewer (card TW16, ADR 0053 as amended) is shown
// apart from a held write: in its own table, with who asked, the asker's
// words as quoted text (another person's words, never rendered as markup or a
// link), the rule that held it when the injection screen or a guard did, and
// its expiry. It offers Answer, with a note of the viewer's own or a grant of
// an item they hold until a date, and Decline, with a reply the asker is
// shown. Core shows a question to its owner alone, so another member's queue
// never carries one.
//
// An answer of the viewer's twin held for the viewer's review (card TW18) is
// decided in Held answers (HeldAnswers.tsx): released, edited or declined,
// never approved.
//
// Batch review (card TW24): a batch filter (the ingest batch, the reader, the
// profile facet) asks core for the plan first: the counts by kind and hold,
// the guard's and screen's holds listed first, what becomes grantable and
// what never can. Accept and Reject appear only with a plan on screen and act
// on exactly the requests it listed, each pinned to the version shown, one
// event per request (data.ts).
import {
  BATCH_KINDS,
  batchContentText,
  batchFilterWords,
  itemHref,
  neverGrantable,
} from "@engram/view";
import { useState } from "react";
import type {
  Actor,
  AnswerAskResponse,
  ApprovalsBatchResponse,
  EngramClient,
  QueuedRequest,
} from "../api/index.ts";
import { useLatest } from "../console/live.ts";
import { Time, Timed } from "../console/Time.tsx";
import {
  actBatchReview,
  answerRequest,
  type BatchFilter,
  planBatchReview,
  refuseRequest,
} from "../data.ts";
import { HeldAnswers } from "../HeldAnswers.tsx";
import type { QueueSectionsProps } from "./types.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What a request's state reads as: a pending one past its expiry is due, not yet expired. */
const stateText = (r: QueuedRequest) =>
  r.state === "pending" && r.due ? "pending, past its expiry" : r.state;

export function QueueSections({
  client,
  viewer,
  requests,
  reload,
  onActed,
  onProblem,
  onDecide,
}: QueueSectionsProps) {
  const [answered, setAnswered] = useState<AnswerAskResponse | null>(null);
  const questions = requests.filter((r) => r.ask !== undefined);
  const answer = (call: Promise<AnswerAskResponse>) =>
    call
      .then((a) => {
        onProblem(null);
        setAnswered(a);
        onActed();
      })
      .catch((e) => onProblem(message(e)));
  return (
    <>
      {answered !== null && <Answered answer={answered} />}
      {questions.length > 0 && (
        <section data-testid="queue-questions">
          <h3>Questions asked of you</h3>
          <p className="muted">
            Colleagues whose question your twin refused, asking you directly. Only you see these.
            Answer with a note of your own or a grant of an item you hold, each read by the asker
            until the date you set, or decline with a reply they are shown.
          </p>
          <div className="table-scroll">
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
                    onDecline={(reply) => {
                      setAnswered(null);
                      onDecide(r.item_id, refuseRequest(client, viewer, r, reply));
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <HeldAnswers
        client={client}
        viewer={viewer}
        reload={reload}
        onActed={onActed}
        onProblem={onProblem}
      />
      <BatchReview client={client} viewer={viewer} onActed={onActed} onProblem={onProblem} />
    </>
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
      <td data-label="from">
        {ask.asker}{" "}
        <span className="muted">
          <Time iso={r.opened_at} />
        </span>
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
      <td data-label="expires">
        {r.expires_at === null ? "no expiry" : <Time iso={r.expires_at} />}
      </td>
      <td>
        {!open ? (
          r.closed_at !== null && (
            <span className="muted" data-testid="queue-question-closed">
              {r.closer} at <Time iso={r.closed_at} /> <code>{r.closed_under}</code>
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
              aria-label="your answer, in your words"
              placeholder="your answer, in your words"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <input
              data-testid="queue-answer-grant"
              aria-label="an item id of yours to grant instead"
              placeholder="or an item id of yours to grant"
              value={grant}
              onChange={(e) => setGrant(e.target.value)}
            />
            <input
              data-testid="queue-answer-expires"
              aria-label="readable until (UTC), 30 days if empty"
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
              aria-label="your reply if you decline"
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

/** What the plane answered to an answer or a decline, exported for its test. */
export function Answered({ answer }: { answer: AnswerAskResponse }) {
  return (
    <p
      className={`outcome decision-${answer.decision}`}
      data-testid="queue-answered"
      data-outcome={answer.outcome}
    >
      <Timed text={`${answer.outcome}: ${answer.message}`} recorded={answer.event.reason} />{" "}
      <code>{answer.event.policy_id}</code>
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
  const latest = useLatest();
  const ask = () => {
    const newest = latest();
    return planBatchReview(client, viewer, filter)
      .then((p) => {
        // A plan of the filter before this one never lands under it.
        if (!newest()) return;
        onProblem(null);
        setDone(null);
        setPlan(p);
      })
      .catch((e) => newest() && onProblem(message(e)));
  };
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
        className="form-row"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <label>
          Batch
          <input
            data-testid="queue-batch-id"
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
          />
        </label>
        <label>
          Read by
          <input
            data-testid="queue-batch-source"
            placeholder="claude-code"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
        </label>
        <label>
          Facet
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
        </label>
        <label>
          Kind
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
        </label>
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
                    v{h.version} {h.hold}: <Timed text={h.reason} /> <code>{h.held_under}</code>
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
                  <code>{c.item_id}</code> not acceptable: <Timed text={c.reason} />{" "}
                  <code>{c.policy_id}</code>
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
                aria-label="why you reject them"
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
