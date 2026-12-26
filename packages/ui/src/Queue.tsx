// The approval queue (card E8.8): at `#/queue`, the requests Plane.approvals
// gives the viewer (card E2.19, ADR 0053): those on an item whose scope the
// read matrix lets the viewer read as a member, each with its item, version,
// target, requester, route and approvers, expiry and state. A pending
// request offers Approve, and Reject with a reason; each is one call the
// plane decides (data.ts), pinned to the version shown, and its decision,
// rule and reason are shown before the queue is read again. Whether the
// viewer may decide a request is core's `may_decide`; nothing here decides.
//
// A request of a frozen product (a question to a person, or an answer held
// for one) is listed with the rest, so none is hidden, and says that it is
// decided with the command line; the build their own tests run on adds its
// sections (frozen/QueueSections.tsx).

import { itemHref, leftText } from "@engram/view";
import { useEffect, useId, useRef, useState } from "react";
import { FROZEN } from "#frozen";
import type { Actor, EngramClient, GateResponse, QueuedRequest } from "./api/index.ts";
import { Id } from "./console/Id.tsx";
import { useClearOnRefresh, useRefresh } from "./console/live.ts";
import { Page, Panel, State, toneOf, Waiting } from "./console/parts.tsx";
import { Time } from "./console/Time.tsx";
import { approveRequest, fetchApprovals, refuseRequest } from "./data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What a request's state reads as: a pending one past its expiry is due, not yet expired. */
const stateText = (r: QueuedRequest) =>
  r.state === "pending" && r.due ? "pending, past its expiry" : r.state;

export function Queue({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [requests, setRequests] = useState<QueuedRequest[] | null>(null);
  const [policy, setPolicy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ itemId: string; answer: GateResponse } | null>(null);
  const [reload, setReload] = useState(0);
  const refresh = useRefresh();
  useClearOnRefresh(setProblem);

  useEffect(() => {
    let live = true;
    void reload;
    void refresh;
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
  }, [client, viewer, reload, refresh]);

  const decided = (itemId: string, call: Promise<GateResponse>) =>
    call
      .then((answer) => {
        setProblem(null);
        setOutcome({ itemId, answer });
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));
  // A question has its own table where the build has one.
  const writes =
    FROZEN === null ? requests : (requests?.filter((r) => r.ask === undefined) ?? null);

  // What waits comes first; what was decided, or ran out, is behind it.
  const waiting = (writes?.filter((r) => r.state === "pending") ?? []).sort((a, b) =>
    (a.expires_at ?? "9") < (b.expires_at ?? "9") ? -1 : 1,
  );
  const over = writes?.filter((r) => r.state !== "pending") ?? [];
  return (
    <Page
      title="Approval queue"
      summary="Memories that wait for a reviewer before anyone else reads them. Approve one into its scope, or reject it with a reason."
      about={
        <>
          The requests on items in the scopes you may read as a member, routed by policy{" "}
          <code data-testid="queue-policy">{policy}</code>. Approving promotes the item into the
          request's target as a reviewer; rejecting refuses it with your reason. The plane decides
          each, and records it as an event. A request opens when a write is held for review or a
          promotion asks for one.
        </>
      }
      aboutTitle="How a request is decided"
      testid="queue"
    >
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {outcome !== null && <Outcome itemId={outcome.itemId} answer={outcome.answer} />}
      {writes === null ? (
        <Waiting what="the queue" failed={problem !== null} />
      ) : writes.length === 0 ? (
        <p className="empty" data-testid="queue-empty">
          No requests you may see. One appears here when a write is held for review, or a promotion
          asks for one.
        </p>
      ) : (
        <>
          <Panel title="Waiting" note="The first to expire first." wide>
            {waiting.length === 0 ? (
              <p className="empty" data-testid="queue-none-waiting">
                Nothing waits for a decision. What was decided is below.
              </p>
            ) : (
              <Requests
                testid="queue-requests"
                last="Decision"
                requests={waiting}
                onApprove={(r) => decided(r.item_id, approveRequest(client, viewer, r))}
                onReject={(r, reason) =>
                  decided(r.item_id, refuseRequest(client, viewer, r, reason))
                }
              />
            )}
          </Panel>
          {over.length > 0 && (
            <Panel title="Decided and expired" wide>
              <Requests testid="queue-over" last="Closed by" requests={over} />
            </Panel>
          )}
        </>
      )}
      {FROZEN !== null && requests !== null && (
        <FROZEN.QueueSections
          client={client}
          viewer={viewer}
          requests={requests}
          reload={reload}
          onActed={() => setReload((n) => n + 1)}
          onProblem={setProblem}
          onDecide={decided}
        />
      )}
    </Page>
  );
}

function Requests({
  testid,
  last,
  requests,
  onApprove,
  onReject,
}: {
  testid: string;
  last: string;
  requests: readonly QueuedRequest[];
  onApprove?: (r: QueuedRequest) => void;
  onReject?: (r: QueuedRequest, reason: string) => void;
}) {
  return (
    <div className="table-scroll">
      <table className="queue-table" data-testid={testid}>
        <thead>
          <tr>
            <th>State</th>
            <th>Item</th>
            <th>Into</th>
            <th>Requested by</th>
            <th>Reviewer</th>
            <th>Expires</th>
            <th className="decide">{last}</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((r) => (
            <Row
              key={`${r.item_id} ${r.version} ${r.target}`}
              request={r}
              onApprove={() => onApprove?.(r)}
              onReject={(reason) => onReject?.(r, reason)}
            />
          ))}
        </tbody>
      </table>
    </div>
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
  // Decided in a section of its own where the build has one, by the command line where it has none.
  const elsewhere = r.hold !== undefined || r.ask !== undefined;
  const open = r.state === "pending" && !r.restore && !elsewhere;
  const left =
    r.state === "pending" && r.expires_at !== null ? leftText(r.expires_at, Date.now()) : null;
  return (
    <tr
      data-testid="queue-request"
      data-item={r.item_id}
      data-state={r.state}
      data-hold={String(r.hold !== undefined)}
      data-due={String(r.due)}
      data-may-decide={String(r.may_decide)}
    >
      <td>
        <State tone={toneOf(r.state)} testid="queue-state">
          {stateText(r)}
        </State>
      </td>
      <td>
        <Id id={r.item_id} href={itemHref(r.item_id)} />
        <span className="under">
          version {r.version}
          {r.scope !== r.target && `, from ${r.scope}`}
        </span>
      </td>
      <td data-label="into">{r.target}</td>
      <td data-label="requested by">
        {r.requester}{" "}
        <span className="under">
          <Time iso={r.opened_at} />
        </span>
      </td>
      <td data-label="reviewer" data-testid="queue-route">
        {r.route === null ? "any reviewer the policy admits" : r.approvers.join(", ")}
        {r.route !== null && (
          <>
            {" "}
            <span className="under">(route {r.route})</span>
          </>
        )}
      </td>
      <td data-label="expires">
        <span data-testid="queue-expires">
          {r.expires_at === null ? "no expiry" : <Time iso={r.expires_at} />}
        </span>
        {left !== null && (
          <span
            className={`under${/ (min|h)$/.test(left) ? " left-soon" : ""}`}
            data-testid="queue-left"
          >
            {left}
          </span>
        )}
      </td>
      <td>
        {elsewhere && r.state === "pending" ? (
          <span className="muted" data-testid="queue-held-answer">
            {FROZEN?.heldNote(r) ?? "decided with the command line, not on this page"}
          </span>
        ) : open ? (
          <Decide request={r} onApprove={onApprove} onReject={onReject} />
        ) : (
          r.closed_at !== null && (
            <span data-testid="queue-closed">
              {r.closer} at <Time iso={r.closed_at} />{" "}
              <code className="under">{r.closed_under}</code>
            </span>
          )
        )}
      </td>
    </tr>
  );
}

/**
 * Approve and Reject, side by side. A rejection needs its reason: Reject
 * without one takes the person to the field, says so, and decides nothing.
 */
function Decide({
  request: r,
  onApprove,
  onReject,
}: {
  request: QueuedRequest;
  onApprove: () => void;
  onReject: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [needed, setNeeded] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const hint = useId();
  return (
    <form
      className="queue-decide"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim() !== "") return onReject(reason);
        setNeeded(true);
        field.current?.focus();
      }}
    >
      {(r.due || !r.may_decide) && (
        <p className="muted">
          {r.due
            ? "Past its expiry: an approval now records it expired."
            : "The plane would refuse your approval."}
        </p>
      )}
      <div className="actions">
        <button type="button" className="primary" data-testid="queue-approve" onClick={onApprove}>
          Approve
        </button>
        <button type="submit" className="danger" data-testid="queue-reject">
          Reject
        </button>
      </div>
      <label>
        Reason, needed to reject
        <input
          ref={field}
          data-testid="queue-reason"
          value={reason}
          aria-invalid={needed}
          aria-describedby={needed ? hint : undefined}
          onChange={(e) => {
            setReason(e.target.value);
            setNeeded(false);
          }}
        />
      </label>
      {needed && (
        <p className="error" role="alert" id={hint} data-testid="queue-reason-needed">
          Say why before you reject it.
        </p>
      )}
    </form>
  );
}

function Outcome({ itemId, answer }: { itemId: string; answer: GateResponse }) {
  const e = answer.event;
  return (
    <p
      className="outcome"
      data-testid="queue-outcome"
      data-decision={answer.decision}
      data-op={e.op}
    >
      <State tone={toneOf(answer.decision)}>{answer.decision}</State>{" "}
      {`${e.op} ${answer.decision} on `}
      <Id id={itemId} copy={false} />
      {": "}
      <span data-recorded="">{e.reason}</span> <code>{e.policy_id}</code>
    </p>
  );
}
