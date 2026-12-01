// The approval queue (card E8.8): at `#/queue`, the requests Plane.approvals
// gives the viewer (card E2.19, ADR 0053): those on an item whose scope the
// read matrix lets the viewer read as a member, each with its item, version,
// target, requester, route and approvers, expiry and state. A pending
// request offers Approve, and Reject with a reason; each is one call the
// plane decides (data.ts), pinned to the version shown, and its decision,
// rule and reason are shown before the queue is read again. Whether the
// viewer may decide a request is core's `may_decide`; nothing here decides.

import { itemHref } from "@engram/view";
import { useEffect, useState } from "react";
import type { Actor, EngramClient, GateResponse, QueuedRequest } from "./api/index.ts";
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
        setOutcome({ itemId, answer });
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));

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
        {requests === null ? (
          <p className="empty">Reading the queue.</p>
        ) : requests.length === 0 ? (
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
              {requests.map((r) => (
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
  const open = r.state === "pending" && !r.restore;
  return (
    <tr
      data-testid="queue-request"
      data-item={r.item_id}
      data-state={r.state}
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
        {!open ? (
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
