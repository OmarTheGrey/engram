// Held answers (card TW18, ADR 0053 as amended), on the queue page at
// `#/queue`: the viewer's twin's answers held for the viewer's review before
// they leave (POST /twin/held), shown to the viewer alone. Each row gives its
// asker, its text as it waits (or as it was delivered), the items it cites
// with their content as they stand, the marks that held it, its state and
// its expiry. A pending one offers Release (POST /twin/held/release), Edit
// (the prose without its label in a text box, saved as the viewer's own
// words by POST /twin/held/edit, still held) and Decline with a reason (POST
// /approvals/refuse; the asker is given the one refusal, never the reason).
// Every act is pinned to the version shown and decided by the plane; its
// outcome, with its rule and reason, is shown before the list is read again.
// The text and the citations are another's words or the viewer's data, shown
// as text: React escapes them, and nothing here renders markup or a link
// from them.
//
// Beside it, the viewer's review-first marks (POST /twin/hold/marks), each
// cleared by one call (POST /twin/hold/unmark), and a form marking a facet,
// an asker or every answer (POST /twin/hold/mark). Test ids:
//   held-answers (the section), held-empty, held-answer (one row: data-id,
//   data-asker, data-state, data-version, data-due, data-may-decide),
//   held-state, held-text, held-citation (data-id), held-marks-of,
//   held-release, held-edit, held-edit-text, held-edit-save,
//   held-edit-cancel, held-decline-reason, held-decline, held-closed,
//   held-outcome (data-outcome: released, declined, edited or denied;
//   data-event: the act's event id; data-rule);
//   hold-review-first (the panel), hold-marks, hold-marks-empty, hold-mark
//   (one mark: data-id, data-target), hold-unmark, hold-mark-form,
//   hold-mark-kind, hold-mark-facet, hold-mark-asker, hold-mark-set,
//   hold-mark-outcome (data-decision, data-rule).

import { contentText, humanText, itemHref } from "@engram/view";
import { useEffect, useState } from "react";
import type {
  Actor,
  EngramClient,
  HeldAnswerShape,
  HeldAnswersResponse,
  HeldMarkShape,
  HoldMarkResponse,
  HoldMarksResponse,
  MemoryEvent,
} from "./api/index.ts";
import { Time, Timed } from "./console/Time.tsx";
import {
  declineHeld,
  editHeld,
  fetchHeldAnswers,
  fetchHoldMarks,
  type HoldTarget,
  heldBody,
  markHold,
  releaseHeld,
  unmarkHold,
} from "./data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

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

/** What a mark covers, in words. */
const markWords = (m: Pick<HeldMarkShape, "target" | "facet" | "asker">) =>
  m.target === "facet"
    ? `facet ${m.facet}`
    : m.target === "asker"
      ? `answers to ${m.asker}`
      : "every answer";

/** What a held answer's state reads as: a pending one past its expiry is due. */
const stateText = (h: HeldAnswerShape) =>
  h.state === "pending" && h.due ? "pending, past its expiry" : h.state;

/** One act's outcome on a held answer, as the page shows it. */
interface Acted {
  itemId: string;
  outcome: "released" | "declined" | "edited" | "denied";
  event: MemoryEvent;
  message: string;
}

export function HeldAnswers({
  client,
  viewer,
  reload,
  onActed,
  onProblem,
}: {
  client: EngramClient;
  viewer: Actor;
  /** Bumped by the queue after any act, so the list is read again. */
  reload: number;
  onActed: () => void;
  onProblem: (p: string | null) => void;
}) {
  const [held, setHeld] = useState<HeldAnswersResponse | null>(null);
  const [marks, setMarks] = useState<HoldMarksResponse | null>(null);
  const [acted, setActed] = useState<Acted | null>(null);
  const [marked, setMarked] = useState<HoldMarkResponse | null>(null);

  useEffect(() => {
    let live = true;
    void reload;
    Promise.all([fetchHeldAnswers(client, viewer), fetchHoldMarks(client, viewer)])
      .then(([h, m]) => {
        if (!live) return;
        setHeld(h);
        setMarks(m);
      })
      .catch((e) => live && onProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload, onProblem]);

  /** Runs one act, shows its outcome and reads the list again; resolves whether the plane allowed it. */
  const act = (itemId: string, call: Promise<Omit<Acted, "itemId">>) =>
    call
      .then((a) => {
        onProblem(null);
        setMarked(null);
        setActed({ itemId, ...a });
        onActed();
        return a.outcome !== "denied";
      })
      .catch((e) => {
        onProblem(message(e));
        return false;
      });
  const holdAct = (itemId: string, call: ReturnType<typeof releaseHeld>) =>
    act(
      itemId,
      call.then((r) => ({ outcome: r.outcome, event: r.event, message: r.message })),
    );
  const mark = (call: Promise<HoldMarkResponse>) =>
    call
      .then((m) => {
        onProblem(null);
        setActed(null);
        setMarked(m);
        onActed();
        return m.decision === "allow";
      })
      .catch((e) => {
        onProblem(message(e));
        return false;
      });

  // Outside the viewer's own person context core answers none: nothing to show.
  if (held === null || !held.answered) return null;
  return (
    <section className="held" data-testid="held-answers">
      <h3>Held answers</h3>
      <p className="muted">
        Answers your twin composed for a colleague and held for your review before they leave, by a
        review-first mark or by the write gate. Only you see these. Release sends the text, labelled
        as reviewed by you, to its asker alone, never the item; Edit replaces the prose with your
        own words, still held; Decline gives its asker the one refusal, never your reason.
      </p>
      {acted !== null && <ActOutcome acted={acted} />}
      {held.held.length === 0 ? (
        <p className="empty" data-testid="held-empty">
          No answer of your twin waits for your review.
        </p>
      ) : (
        <table className="queue-table">
          <thead>
            <tr>
              <th>State</th>
              <th>To</th>
              <th>Answer</th>
              <th>Expires</th>
              <th>Decide</th>
            </tr>
          </thead>
          <tbody>
            {held.held.map((h) => (
              <HeldRow
                key={h.item_id}
                held={h}
                onRelease={() => holdAct(h.item_id, releaseHeld(client, viewer, h))}
                onEdit={(answer) => holdAct(h.item_id, editHeld(client, viewer, h, answer))}
                onDecline={(reason) =>
                  act(
                    h.item_id,
                    declineHeld(client, viewer, held.person, h, reason).then((g) => ({
                      outcome: g.decision === "allow" ? ("declined" as const) : ("denied" as const),
                      event: g.event,
                      message: g.event.reason,
                    })),
                  )
                }
              />
            ))}
          </tbody>
        </table>
      )}
      {marks?.answered === true && (
        <ReviewFirst
          marks={marks}
          marked={marked}
          onMark={(target) => mark(markHold(client, viewer, target))}
          onClear={(id) => mark(unmarkHold(client, viewer, id))}
        />
      )}
    </section>
  );
}

/** What the plane answered to an act, exported for its test. */
export function ActOutcome({ acted }: { acted: Acted }) {
  const e = acted.event;
  const decision = acted.outcome === "denied" ? "deny" : "allow";
  return (
    <p
      className={`outcome decision-${decision}`}
      data-testid="held-outcome"
      data-outcome={acted.outcome}
      data-event={e.id}
      data-rule={e.policy_id}
    >
      {`${acted.outcome} on ${acted.itemId}: `}
      <Timed text={acted.message} recorded={e.reason} />
      {acted.outcome === "denied" && !acted.message.includes(e.reason) && (
        <span data-recorded=""> ({e.reason})</span>
      )}{" "}
      <code>{e.policy_id}</code>
    </p>
  );
}

/** One held answer: its asker, its text and citations as text, the marks that held it, and its acts. */
function HeldRow({
  held: h,
  onRelease,
  onEdit,
  onDecline,
}: {
  held: HeldAnswerShape;
  onRelease: () => void;
  onEdit: (answer: string) => Promise<boolean>;
  onDecline: (reason: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const open = h.state === "pending";
  return (
    <tr
      data-testid="held-answer"
      data-id={h.item_id}
      data-asker={h.asker}
      data-state={h.state}
      data-version={String(h.version)}
      data-due={String(h.due)}
      data-may-decide={String(h.may_decide)}
    >
      <td className={`state state-${h.state}`} data-testid="held-state">
        {stateText(h)}
      </td>
      <td>
        {h.asker}{" "}
        <span className="muted">
          <Time iso={h.opened_at} />
        </span>
      </td>
      <td>
        {h.text === null ? (
          <span className="muted">its text was erased</span>
        ) : (
          <blockquote className="held-text" data-testid="held-text">
            {h.text}
          </blockquote>
        )}
        <span className="muted">
          <a href={itemHref(h.item_id)}>
            <code>{h.item_id}</code>
          </a>{" "}
          v{h.version}, {h.kind === "user" ? "your own words" : `${h.kind} words`}
        </span>
        {h.citations.length > 0 && (
          <ul className="held-citations">
            {h.citations.map((c) => (
              <li key={c.item_id} data-testid="held-citation" data-id={c.item_id}>
                <a href={itemHref(c.item_id)}>
                  <code>{c.item_id}</code>
                </a>{" "}
                {c.content === null ? (
                  <span className="muted">no longer held as yours</span>
                ) : (
                  contentText({ content: c.content })
                )}
              </li>
            ))}
          </ul>
        )}
        <span className="muted" data-testid="held-marks-of">
          {h.marks.length === 0
            ? "held by the write gate"
            : `held by your mark${h.marks.length === 1 ? "" : "s"} on ${h.marks.map(markWords).join(", ")}`}{" "}
          <code>{h.held_under}</code>
        </span>
      </td>
      <td>{h.expires_at === null ? "no expiry" : <Time iso={h.expires_at} />}</td>
      <td>
        {!open ? (
          h.closed_at !== null && (
            <span className="muted" data-testid="held-closed">
              at <Time iso={h.closed_at} />
              {h.closed_by !== null && (
                <>
                  {" "}
                  by event <code>{h.closed_by}</code>
                </>
              )}
            </span>
          )
        ) : (
          <div className="queue-decide">
            <span className="muted">
              {h.due
                ? "past its expiry: nothing is delivered, and its asker is given the one refusal"
                : h.may_decide
                  ? "you may release, edit or decline it"
                  : "the plane would refuse your decision"}
            </span>
            <button
              type="button"
              data-testid="held-release"
              title={humanText(h.plans.release)}
              onClick={onRelease}
            >
              Release
            </button>
            {editing === null ? (
              <button
                type="button"
                data-testid="held-edit"
                onClick={() => setEditing(heldBody(h.text))}
              >
                Edit
              </button>
            ) : (
              <>
                <textarea
                  data-testid="held-edit-text"
                  aria-label="the answer in your words, citing each item as [its id]"
                  value={editing}
                  onChange={(e) => setEditing(e.target.value)}
                />
                <button
                  type="button"
                  data-testid="held-edit-save"
                  disabled={editing.trim() === ""}
                  onClick={() => void onEdit(editing.trim()).then((ok) => ok && setEditing(null))}
                >
                  Save
                </button>
                <button
                  type="button"
                  data-testid="held-edit-cancel"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
              </>
            )}
            <input
              data-testid="held-decline-reason"
              placeholder="why you decline it (never shown to the asker)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button
              type="button"
              data-testid="held-decline"
              title={humanText(h.plans.decline)}
              disabled={reason.trim() === ""}
              onClick={() => onDecline(reason.trim())}
            >
              Decline
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

/** The viewer's review-first marks, each cleared by one call, and a form setting one. */
function ReviewFirst({
  marks,
  marked,
  onMark,
  onClear,
}: {
  marks: HoldMarksResponse;
  marked: HoldMarkResponse | null;
  onMark: (target: HoldTarget) => Promise<boolean>;
  onClear: (markId: string) => void;
}) {
  const [kind, setKind] = useState<"facet" | "asker" | "all">("facet");
  const [facet, setFacet] = useState<(typeof FACETS)[number]>("expertise");
  const [asker, setAsker] = useState("");
  const target: HoldTarget | null =
    kind === "facet"
      ? { facet }
      : kind === "all"
        ? { all: true }
        : asker.trim() === ""
          ? null
          : { asker: asker.trim() };
  return (
    <section className="held-marks" data-testid="hold-review-first">
      <h4>Review first</h4>
      <p className="muted">
        An answer your twin gives under one of these marks waits here for your review before it
        leaves. Clearing a mark holds nothing new; answers it already held stay held.
      </p>
      {marked !== null && (
        <p
          className={`outcome decision-${marked.decision}`}
          data-testid="hold-mark-outcome"
          data-decision={marked.decision}
          data-rule={marked.event.policy_id}
        >
          <Timed text={marked.message} recorded={marked.event.reason} />{" "}
          <code>{marked.event.policy_id}</code>
        </p>
      )}
      {marks.marks.length === 0 ? (
        <p className="empty" data-testid="hold-marks-empty">
          No marks: your twin's answers leave without your review.
        </p>
      ) : (
        <ul data-testid="hold-marks">
          {marks.marks.map((m) => (
            <li key={m.id} data-testid="hold-mark" data-id={m.id} data-target={m.target}>
              {markWords(m)}{" "}
              <span className="muted">
                set at <Time iso={m.set_at} />
                {m.agent ? " by your agent" : ""}
              </span>{" "}
              <button
                type="button"
                data-testid="hold-unmark"
                title={humanText(m.plan)}
                onClick={() => onClear(m.id)}
              >
                Clear
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="queue-decide"
        data-testid="hold-mark-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (target === null) return;
          void onMark(target).then((ok) => ok && setAsker(""));
        }}
      >
        <select
          data-testid="hold-mark-kind"
          aria-label="what to hold"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option value="facet">answers citing a facet</option>
          <option value="asker">answers to one asker</option>
          <option value="all">every answer</option>
        </select>
        {kind === "facet" && (
          <select
            data-testid="hold-mark-facet"
            aria-label="facet"
            value={facet}
            onChange={(e) => setFacet(e.target.value as (typeof FACETS)[number])}
          >
            {FACETS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        )}
        {kind === "asker" && (
          <input
            data-testid="hold-mark-asker"
            aria-label="the asker's id"
            placeholder="the asker's id, such as person:sam"
            value={asker}
            onChange={(e) => setAsker(e.target.value)}
          />
        )}
        <button type="submit" data-testid="hold-mark-set" disabled={target === null}>
          Mark review-first
        </button>
      </form>
    </section>
  );
}
