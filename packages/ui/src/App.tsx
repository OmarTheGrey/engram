// The inspector v0 (cards E8.5 and E8.6; plan docs/tasks/gate-b-plan.md,
// decision 5): the workspace as one viewer. The viewer picker starts from the
// viewer `engram serve --as` named; the scope lanes are one Plane.read as the
// viewer; the timeline is the events visibleEvents gives the viewer, filtered
// here by scope, op and decision; selecting an event shows its detail, and a
// read the viewer made is explained (Plane.explain) with the filtered counts
// its event records. Another actor's read shows its event and the line that
// only its reader may explain it. Every call goes through the generated
// client (data.ts); the logic of each view is in @engram/view.
//
// The twin screens (card E9.4): the lanes are grouped into the viewer's
// person scope, its role scopes, the team and org scopes it is a member of,
// and what it reached through a grant; each item lists its grants, and in a
// scope the viewer is a member of, the grants editor adds or removes one
// through Plane.changeGrants. The plane decides; the editor shows the
// decision and its event's rule and reason, and the lanes and timeline are
// read again, so the change's update event appears on the timeline.
//
// The item page (card E8.11): at `#/item/<id>`, opened from a lane's item or
// an event's detail, the item's provenance graph, its version diff and the
// events naming it, from the same read and events. It is loaded lazily, so
// the graph library is fetched only there. The timeline is the event table
// (EventTable.tsx): virtualised, sortable, filtered by type, decision, actor
// and scope.
//
// Who can read this memory (card E2.13): the item page asks the plane who
// can read the item as the viewer (Plane.whoCanReadItem through data.ts).
//
// The approval queue (card E8.8): at `#/queue` (Queue.tsx), the requests the
// viewer may see, each approved or rejected through the plane. On a server
// with credentials the page sends the key it was given (credential.ts), in
// memory only, and the viewer is the key's actor (GET /viewer); a call
// answered 401 shows the key field.
//
// The Procedures screens (card E9.6): at `#/procedures` and
// `#/procedures/<id>` (Procedures.tsx), the procedural candidates the viewer
// may see with their validation records, and their admission through the plane.
// The findings view (card E8.7): at `#/findings` (Findings.tsx), the open lint
// findings the viewer may see, grouped by lint and scope, each resolved
// through the plane by retiring, moving or adding provenance to its item.
// The diff screen (card E8.10): at `#/diff` (ScopeDiff.tsx), one of the
// viewer's scopes at two points of the log, its added, removed and changed
// items as core's scopeDiff gives them.
//
// Whose act it was (card TW4): the timeline carries a badge per event, from
// POST /events/attestations as the viewer, and an event's detail says how its
// actor was verified, so a person's act and an agent's delegated act differ
// at a glance.
//
// The Knowledge screens (card E9.3): at `#/knowledge` (Knowledge.tsx), the
// sources the viewer's items cite, a source's lineage to the items and the
// viewer's reads of them, and the open conflicts, each settled through the plane.
//
// What is not recorded (card TW40): at `#/consent` (Consent.tsx), the opt-outs
// of the viewer's own person scope, declared or the policy's, each declared one
// withdrawn and a new one declared through the plane.
//
// The twin profile screen (card TW10): at `#/twin` the viewer's own twin and
// at `#/twin/<person>` a person's (TwinProfile.tsx), by facet, confirmed apart
// from guessed, each line with its source and who can read it; the person
// corrects, retires, confirms and withholds from it, each act one route call
// the plane decides. It reads no lanes: arriving there records no lanes' read.
//
// Who was told what (card TW14): at `#/told` (Disclosures.tsx), the viewer's
// own record of each read through its grants and each ask of its twin, one
// lane per reader; an item's page asks who was told that item.
//
// Ask a twin (card TW43): at `#/ask` and `#/ask/<person>` (TwinAsk.tsx), the
// colleague's side: a question to a named person's twin, read as the viewer,
// its answer under card TW15's label with each cited item and the rule that
// admitted it, or the one refusal with Ask the person (card TW16). It reads
// no lanes: arriving there records no read; only asking does.

import {
  ASK_HASH,
  askHref,
  DIFF_HASH,
  DISCLOSURES_HASH,
  EMPTY_DRAFT,
  type ExplainView,
  FINDINGS_HASH,
  formatMemberships,
  GRANT_CLASSES,
  GRANT_EXPIRY_NOTE,
  GRANT_MODES,
  type GrantDraft,
  type GrantOutcome,
  grantFrom,
  grantLabel,
  grantOutcome,
  itemHref,
  KNOWLEDGE_HASH,
  keepSelection,
  type Lane,
  type LaneItem,
  LEVELS,
  laneGroups,
  NO_FILTER,
  PROCEDURES_HASH,
  parseAskRoute,
  parseProceduresRoute,
  parseRoute,
  type Route,
  reachText,
  score,
  type TimelineFilter,
  TWIN_HASH,
  viewerFrom,
} from "@engram/view";
import { lazy, type ReactNode, Suspense, useEffect, useMemo, useState } from "react";
import type { Actor, EngramClient, Grant, MemoryEvent } from "./api/index.ts";
import { Consent } from "./Consent.tsx";
import { type KeyHolder, takeKey } from "./credential.ts";
import { Disclosures } from "./Disclosures.tsx";
import {
  ApiError,
  changeGrants,
  fetchDisclosures,
  fetchExplain,
  fetchViewer,
  fetchWhoCanRead,
  type Inspection,
  inspect,
} from "./data.ts";
import { EventTable } from "./EventTable.tsx";
import { Findings } from "./Findings.tsx";
import { InterviewPanel } from "./Interview.tsx";
import { Knowledge } from "./Knowledge.tsx";
import { reasonAndNext } from "./next-step.ts";
import { Procedures } from "./Procedures.tsx";
import { ProfilePanel } from "./Profile.tsx";
import { EventDetail, Pair } from "./parts.tsx";
import { Queue } from "./Queue.tsx";
import { ScopeDiffScreen } from "./ScopeDiff.tsx";
import { TwinAsk } from "./TwinAsk.tsx";
import { TwinProfile } from "./TwinProfile.tsx";
import { VoicePanel } from "./Voice.tsx";

const ItemPage = lazy(() => import("./ItemPage.tsx"));

type GrantChangeRequest = { add?: Grant[]; remove?: Grant[] };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The queue's page, which @engram/view's routes do not name. */
const QUEUE_HASH = "#/queue";
/** Card TW40: what is not recorded in the viewer's own person scope. */
const CONSENT_HASH = "#/consent";

export function App({ client, credential }: { client: EngramClient; credential?: KeyHolder }) {
  const [viewer, setViewer] = useState<Actor | null>(null);
  // A 401 from the server: it needs the key the page was not given (card E8.8).
  const [needsKey, setNeedsKey] = useState(false);
  const [keyTry, setKeyTry] = useState(0);
  const [hash, setHash] = useState(() => window.location.hash);
  const [ready, setReady] = useState(false);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TimelineFilter>(NO_FILTER);
  // On a change of viewer the selection stays only if it is a read (another
  // actor's read then shows its event and who may explain it, decision 5) or
  // the new viewer may see it (keepSelection); the filters reset.
  const [selected, setSelected] = useState<MemoryEvent | null>(null);
  const [explain, setExplain] = useState<ExplainView | null>(null);
  // A grant change reads the lanes and the timeline again (card E9.4); its
  // decision stays on screen until the viewer changes.
  const [reload, setReload] = useState(0);
  const [outcome, setOutcome] = useState<GrantOutcome | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const procedures = parseProceduresRoute(hash);
  // Card TW43: Ask a twin, for the person its address names.
  const asking = parseAskRoute(hash);

  useEffect(() => {
    const follow = () => {
      // A key pasted into the address of the open page (review finding E8.8-5): taken, and gone from it.
      if (credential !== undefined && takeKey(credential, window)) setKeyTry((n) => n + 1);
      setRoute(parseRoute(window.location.hash));
      setHash(window.location.hash);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [credential]);

  useEffect(() => {
    let live = true;
    void keyTry;
    fetchViewer(client)
      .then((v) => {
        if (!live) return;
        setNeedsKey(false);
        setError(null);
        setViewer(v);
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401 && credential !== undefined)
          setNeedsKey(true);
        else setError(message(e));
      })
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [client, credential, keyTry]);

  // A new viewer resets the timeline's filters and clears a grant decision.
  const chooseViewer = (next: Actor) => {
    setOutcome(null);
    setFilter(NO_FILTER);
    setViewer(next);
  };

  // The diff screen shows no lanes, so arriving there reads none and records
  // no read (card E8.10, review finding E8.10-6); leaving it reads them again.
  // Card TW10: the twin profile screen reads the profile, not the lanes.
  // Card TW14: the record of who was told what reads only the record, so
  // viewing it appends nothing.
  // Card TW43: Ask a twin reads only when the viewer asks.
  const onDiff =
    hash === DIFF_HASH || route.page === "twin" || hash === DISCLOSURES_HASH || asking !== null;

  useEffect(() => {
    if (viewer === null || onDiff) return;
    let live = true;
    // The read is again on every change of viewer and after every grant change.
    void reload;
    setInspection(null);
    setError(null);
    inspect(client, viewer)
      .then((i) => {
        if (!live) return;
        setSelected((s) => keepSelection(s, i.events));
        setInspection(i);
      })
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload, onDiff]);

  useEffect(() => {
    setExplain(null);
    if (viewer === null || selected === null || selected.op !== "read") return;
    let live = true;
    fetchExplain(client, viewer, selected, inspection?.contents)
      .then((v) => live && setExplain(v))
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, selected, inspection]);

  return (
    <div className="app">
      <header>
        <h1>Engram inspector</h1>
        <nav>
          <a href="#/" data-testid="nav-workspace">
            Workspace
          </a>{" "}
          <a href={QUEUE_HASH} data-testid="nav-queue">
            Approval queue
          </a>{" "}
          <a href={PROCEDURES_HASH} data-testid="nav-procedures">
            Procedures
          </a>{" "}
          <a href={FINDINGS_HASH} data-testid="nav-findings">
            Findings
          </a>{" "}
          <a href={DIFF_HASH} data-testid="nav-diff">
            Scope diff
          </a>{" "}
          <a href={KNOWLEDGE_HASH} data-testid="nav-knowledge">
            Knowledge
          </a>{" "}
          <a href={CONSENT_HASH} data-testid="nav-consent">
            Not recorded
          </a>{" "}
          <a href={TWIN_HASH} data-testid="nav-twin">
            Twin profile
          </a>{" "}
          <a href={DISCLOSURES_HASH} data-testid="nav-told">
            Who was told
          </a>{" "}
          <a href={ASK_HASH} data-testid="nav-ask">
            Ask a twin
          </a>
        </nav>
        {ready && <ViewerPicker viewer={viewer} onChange={chooseViewer} />}
      </header>
      {needsKey && credential !== undefined && (
        <KeyForm
          onKey={(key) => {
            credential.key = key;
            setKeyTry((n) => n + 1);
          }}
        />
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {ready && viewer === null && (
        <p className="empty">Name a viewer to see what it may read and the events it may see.</p>
      )}
      {inspection !== null && route.page === "item" && (
        <Suspense fallback={<p className="empty">Loading the item's page.</p>}>
          <ItemPage
            key={`${inspection.viewer.id} ${route.itemId}`}
            itemId={route.itemId}
            inspection={inspection}
            onAsk={(itemId) => fetchWhoCanRead(client, inspection.viewer, itemId)}
            onTold={(itemId) => fetchDisclosures(client, inspection.viewer, itemId)}
          />
        </Suspense>
      )}
      {viewer !== null && route.page === "twin" && (
        <TwinProfile
          key={`${viewer.id} ${route.person ?? viewer.id}`}
          client={client}
          viewer={viewer}
          person={route.person ?? viewer.id}
        />
      )}
      {viewer !== null && asking !== null && (
        <TwinAsk
          key={`${viewer.id} ${asking.person ?? ""}`}
          client={client}
          viewer={viewer}
          person={asking.person}
        />
      )}
      {viewer !== null && hash === QUEUE_HASH && <Queue client={client} viewer={viewer} />}
      {viewer !== null && hash === CONSENT_HASH && (
        <Consent key={viewer.id} client={client} viewer={viewer} />
      )}
      {viewer !== null && hash === DISCLOSURES_HASH && (
        <Disclosures key={viewer.id} client={client} viewer={viewer} />
      )}
      {viewer !== null && procedures !== null && (
        <Procedures client={client} viewer={viewer} route={procedures} />
      )}
      {viewer !== null && hash === FINDINGS_HASH && (
        <Findings key={viewer.id} client={client} viewer={viewer} />
      )}
      {viewer !== null && hash === DIFF_HASH && (
        <ScopeDiffScreen key={viewer.id} client={client} viewer={viewer} />
      )}
      {viewer !== null && hash === KNOWLEDGE_HASH && (
        <Knowledge key={viewer.id} client={client} viewer={viewer} />
      )}
      {inspection !== null &&
        route.page === "workspace" &&
        hash !== QUEUE_HASH &&
        hash !== CONSENT_HASH &&
        hash !== DISCLOSURES_HASH &&
        hash !== DIFF_HASH &&
        hash !== FINDINGS_HASH &&
        hash !== KNOWLEDGE_HASH &&
        asking === null &&
        procedures === null && (
          <main>
            <Lanes
              client={client}
              viewer={inspection.viewer}
              lanes={inspection.lanes}
              readId={inspection.read.event.id}
              policy={inspection.read.policy}
              outcome={outcome}
              onGrant={(itemId, change) => {
                if (viewer === null) return;
                changeGrants(client, viewer, itemId, change)
                  .then((r) => {
                    setOutcome(grantOutcome(itemId, r));
                    setReload((n) => n + 1);
                  })
                  .catch((e) => setError(message(e)));
              }}
            />
            <section className="timeline">
              <h2>Timeline</h2>
              <EventTable
                events={inspection.events}
                attestations={inspection.attestations}
                viewer={inspection.viewer.id}
                filter={filter}
                onFilter={setFilter}
                selected={selected}
                onSelect={setSelected}
              />
            </section>
            <aside>
              {selected === null ? (
                <p className="empty">Select an event to see its detail.</p>
              ) : (
                <>
                  <EventDetail
                    event={selected}
                    attestation={inspection.attestations.get(selected.id)}
                    attested
                    viewer={inspection.viewer.id}
                  />
                  {explain !== null && <Explain view={explain} />}
                </>
              )}
            </aside>
          </main>
        )}
    </div>
  );
}

/**
 * The key field (card E8.8): shown when the server answered 401. The key
 * typed goes to the page's memory only, never to storage or the address.
 */
function KeyForm({ onKey }: { onKey: (key: string) => void }) {
  const [key, setKey] = useState("");
  return (
    <form
      className="key"
      data-testid="key-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (key.trim() !== "") onKey(key.trim());
      }}
    >
      <p>
        This server needs a credential (ADR 0042): an API key or a token for the actor you view as.
        The page keeps it in memory only, until it is closed or reloaded. Type it here rather than
        in the address: a browser keeps every address it opened in its history.
      </p>
      <label>
        Key
        <input
          type="password"
          autoComplete="off"
          data-testid="key-input"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <button type="submit" data-testid="key-apply">
        Use this key
      </button>
    </form>
  );
}

function ViewerPicker({
  viewer,
  onChange,
}: {
  viewer: Actor | null;
  onChange: (viewer: Actor) => void;
}) {
  const [id, setId] = useState(viewer?.id ?? "");
  const [level, setLevel] = useState<string>(viewer?.level ?? "person");
  const [memberships, setMemberships] = useState(formatMemberships(viewer?.memberships ?? []));
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="viewer"
      onSubmit={(e) => {
        e.preventDefault();
        const next = viewerFrom(id, level, memberships);
        if (typeof next === "string") return setProblem(next);
        setProblem(null);
        onChange(next);
      }}
    >
      <label>
        Viewer
        <input data-testid="viewer-id" value={id} onChange={(e) => setId(e.target.value)} />
      </label>
      <label>
        Level
        <select data-testid="viewer-level" value={level} onChange={(e) => setLevel(e.target.value)}>
          {LEVELS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <label>
        Member scopes
        <input
          data-testid="viewer-memberships"
          value={memberships}
          onChange={(e) => setMemberships(e.target.value)}
        />
      </label>
      <button type="submit" data-testid="viewer-apply">
        View as
      </button>
      {viewer !== null && (
        <span className="muted" data-testid="viewer-current">
          viewing as {viewer.id}
        </span>
      )}
      {problem !== null && <span className="error">{problem}</span>}
    </form>
  );
}

function Lanes({
  client,
  viewer,
  lanes,
  readId,
  policy,
  outcome,
  onGrant,
}: {
  client: EngramClient;
  viewer: Actor;
  lanes: Lane[];
  readId: string;
  policy: string;
  outcome: GrantOutcome | null;
  onGrant: (itemId: string, change: GrantChangeRequest) => void;
}) {
  const groups = useMemo(() => laneGroups(lanes), [lanes]);
  return (
    <section className="lanes">
      <h2>Scope lanes</h2>
      <p className="muted">
        What the viewer may read now, from one read through the plane (read{" "}
        <code data-testid="lanes-read">{readId}</code>) under policy{" "}
        <code data-testid="lanes-policy">{policy}</code>.
      </p>
      {groups.map((group) => (
        <div className="lane-group" key={group.key} data-testid="lane-group" data-group={group.key}>
          <h3>{group.title}</h3>
          <p className="muted lane-group-note">{group.note}</p>
          {group.lanes.length === 0 ? (
            <p className="muted" data-testid="lane-group-empty">
              The viewer is a member of no {group.key === "role" ? "role" : "person"} scope.
            </p>
          ) : (
            <div className="lane-row">
              {group.lanes.map((lane) => (
                <LaneView
                  key={lane.scope}
                  lane={lane}
                  outcome={outcome}
                  onGrant={onGrant}
                  profile={
                    // Card TW6: a person scope's lane offers that person's twin profile, read as the viewer.
                    lane.kind === "person" ? (
                      <>
                        <ProfilePanel
                          key={`${viewer.id} ${lane.scope}`}
                          client={client}
                          viewer={viewer}
                          person={lane.scope}
                        />
                        {/* Card TW9: the viewer's own lane offers the interview that builds the profile. */}
                        {lane.scope === viewer.id && (
                          <InterviewPanel
                            key={`interview ${viewer.id}`}
                            client={client}
                            viewer={viewer}
                          />
                        )}
                        {/* Card TW19: the viewer's own lane offers their voice profile. */}
                        {lane.scope === viewer.id && (
                          <VoicePanel key={`voice ${viewer.id}`} client={client} viewer={viewer} />
                        )}
                      </>
                    ) : null
                  }
                />
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

function LaneView({
  lane,
  outcome,
  onGrant,
  profile,
}: {
  lane: Lane;
  outcome: GrantOutcome | null;
  onGrant: (itemId: string, change: GrantChangeRequest) => void;
  profile: ReactNode;
}) {
  return (
    <div className="lane" data-testid="lane" data-scope={lane.scope} data-kind={lane.kind}>
      <h4>
        {lane.scope} <span className="muted">{lane.member ? "member" : "through a grant"}</span>
        {/* Card TW43: a colleague's person lane links to Ask a twin for that person. */}
        {lane.kind === "person" && !lane.member && (
          <>
            {" "}
            <a href={askHref(lane.scope)} data-testid="lane-ask" className="muted">
              Ask this twin
            </a>
          </>
        )}
      </h4>
      {profile}
      {lane.items.length === 0 && <p className="muted">nothing to read</p>}
      {lane.items.map((item) => (
        <article key={item.id} className="card" data-testid="lane-item" data-id={item.id}>
          <p>{item.content}</p>
          <p>
            <a href={itemHref(item.id)} data-testid="lane-item-open">
              The item's page
            </a>
          </p>
          <dl>
            <Pair term="class">{item.class}</Pair>
            <Pair term="status">{item.status}</Pair>
            <Pair term="owner">{item.owner}</Pair>
            <Pair term="provenance">{item.provenance}</Pair>
            <Pair term="validity">{item.validity}</Pair>
            <Pair term="rank">{item.rank ?? "-"}</Pair>
          </dl>
          <Grants
            item={item}
            editable={lane.member}
            outcome={outcome?.itemId === item.id ? outcome : null}
            onGrant={onGrant}
          />
        </article>
      ))}
    </div>
  );
}

/**
 * An item's grants, and in a scope the viewer is a member of the editor that
 * adds or removes one. Which change is allowed is the plane's decision.
 */
function Grants({
  item,
  editable,
  outcome,
  onGrant,
}: {
  item: LaneItem;
  editable: boolean;
  outcome: GrantOutcome | null;
  onGrant: (itemId: string, change: GrantChangeRequest) => void;
}) {
  return (
    <div className="grants" data-testid="grants">
      <p className="muted">
        Grants
        {item.grantsShown === "yours" && (
          <span data-testid="grants-yours">
            {" "}
            naming you only; its owner {item.owner} sees all of them
          </span>
        )}
      </p>
      {item.grants.length === 0 ? (
        <p className="muted" data-testid="grants-none">
          none: only members of its scope read it
        </p>
      ) : (
        <ul>
          {item.grants.map((g) => (
            <li key={grantLabel(g)} data-testid="grant" data-to={g.to}>
              {grantLabel(g)}{" "}
              {editable && (
                <button
                  type="button"
                  data-testid="grant-remove"
                  onClick={() => onGrant(item.id, { remove: [g] })}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && <GrantForm onAdd={(g) => onGrant(item.id, { add: [g] })} />}
      {outcome !== null && (
        <p
          data-testid="grant-outcome"
          data-decision={outcome.decision}
          data-event={outcome.eventId}
        >
          <span className={`decision ${outcome.decision}`}>{outcome.decision}</span>{" "}
          <code data-testid="grant-outcome-policy">{outcome.policyId}</code>:{" "}
          {reasonAndNext(outcome.reason).reason}
          {reasonAndNext(outcome.reason).next !== null && (
            <>
              <br />
              <strong data-testid="grant-outcome-next">
                Next step: {reasonAndNext(outcome.reason).next}
              </strong>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function GrantForm({ onAdd }: { onAdd: (grant: Grant) => void }) {
  const [draft, setDraft] = useState<GrantDraft>(EMPTY_DRAFT);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof GrantDraft) => (value: string) => setDraft({ ...draft, [key]: value });
  return (
    <details data-testid="grant-add">
      <summary>Add a grant</summary>
      <form
        className="grant-form"
        onSubmit={(e) => {
          e.preventDefault();
          const grant = grantFrom(draft);
          if (typeof grant === "string") return setProblem(grant);
          setProblem(null);
          onAdd(grant);
        }}
      >
        <label>
          To
          <input
            data-testid="grant-to"
            placeholder="person:sam"
            value={draft.to}
            onChange={(e) => set("to")(e.target.value)}
          />
        </label>
        <label>
          Class
          <select
            data-testid="grant-class"
            value={draft.class}
            onChange={(e) => set("class")(e.target.value)}
          >
            <option value="">none</option>
            {GRANT_CLASSES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Mode
          <select
            data-testid="grant-mode"
            value={draft.mode}
            onChange={(e) => set("mode")(e.target.value)}
          >
            {GRANT_MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Expires (UTC)
          <input
            data-testid="grant-expires"
            placeholder="2026-12-01"
            value={draft.expires}
            onChange={(e) => set("expires")(e.target.value)}
          />
        </label>
        <span className="muted" data-testid="grant-cap-note">
          {GRANT_EXPIRY_NOTE}
        </span>
        <button type="submit" data-testid="grant-submit">
          Grant
        </button>
        {problem !== null && (
          <span className="error" data-testid="grant-problem">
            {problem}
          </span>
        )}
      </form>
    </details>
  );
}

function Explain({ view }: { view: ExplainView }) {
  if (view.kind === "not-read") return null;
  if (view.kind === "other")
    return (
      <section className="explain" data-testid="explain">
        <h2>Explain</h2>
        <p data-testid="explain-other">{view.line}</p>
      </section>
    );
  const { counts } = view;
  return (
    <section className="explain" data-testid="explain">
      <h2>Explain</h2>
      {counts === null ? (
        <p className="muted" data-testid="explain-counts-note">
          {view.countsNote}
        </p>
      ) : (
        <>
          <p>
            Returned {counts.returned} of {counts.candidates} candidates;{" "}
            <strong data-testid="explain-filtered">{counts.filtered}</strong> filtered.
          </p>
          <ul>
            {view.categories.map((c) => (
              <li key={c.key} data-testid="explain-category" data-key={c.key}>
                {c.count} {c.label}
              </li>
            ))}
          </ul>
          <p className="muted" data-testid="explain-reach">
            {reachText(counts.out_of_reach)}
          </p>
        </>
      )}
      <p className="muted" data-testid="explain-content-note">
        An item's text is what the lanes show now, not its text when the read was made; an item not
        in the lanes shows its id only.
      </p>
      <table>
        <thead>
          <tr>
            <th>rank</th>
            <th>item (content now)</th>
            <th>score</th>
            <th>admitted by</th>
            <th>grants used</th>
            <th>validity</th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((r) => (
            <tr key={r.itemId} data-testid="explain-row" data-id={r.itemId}>
              <td>{r.rank}</td>
              <td>
                {r.content ?? <code>{r.itemId}</code>}
                {r.content !== null && (
                  <div className="muted">
                    <code>{r.itemId}</code>
                  </div>
                )}
              </td>
              <td>
                {score(r.total)}
                <div className="muted">
                  {r.components.map(([name, value]) => `${name} ${score(value)}`).join(", ")}
                </div>
              </td>
              <td>
                <code>{r.admittedBy}</code>
              </td>
              <td>{r.grantsUsed.length === 0 ? "-" : r.grantsUsed.join(", ")}</td>
              <td>{r.validity}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
