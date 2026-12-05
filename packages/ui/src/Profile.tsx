// The twin profile panel (card TW6): on a person scope's lane, what that
// person's twin holds as the viewer may see it, read only. It asks
// POST /twin/profile as the viewer when opened (one read through the plane),
// and shows @engram/view's profileView of the answer: the facts by facet,
// confirmed apart from guessed, each with its kind, validity and admitting
// rule, then the scope's other items by class, and what the budget left out,
// which the plane names to the person alone. Card TW10's full profile
// screen, with its corrections, builds on it. Nothing here decides anything.
import { profileView } from "@engram/view";
import { useState } from "react";
import type { Actor, EngramClient, TwinProfileResponse } from "./api/index.ts";
import { fetchProfile } from "./data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ProfilePanel({
  client,
  viewer,
  person,
}: {
  client: EngramClient;
  viewer: Actor;
  person: string;
}) {
  const [answer, setAnswer] = useState<TwinProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = () => {
    setBusy(true);
    setError(null);
    fetchProfile(client, viewer, person)
      .then(setAnswer)
      .catch((e) => setError(message(e)))
      .finally(() => setBusy(false));
  };
  return (
    <section className="profile" data-testid="profile-panel" data-person={person}>
      <button type="button" data-testid="profile-open" onClick={open} disabled={busy}>
        {answer === null ? "Twin profile" : "Read the twin profile again"}
      </button>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {answer !== null && <ProfileBody answer={answer} />}
    </section>
  );
}

function ProfileBody({ answer }: { answer: TwinProfileResponse }) {
  const v = profileView(answer.profile);
  const c = v.counts;
  return (
    <div data-testid="profile-body">
      <p className="muted">
        {v.heading}, from one read through the plane (read{" "}
        <code data-testid="profile-read">{answer.profile.read_id}</code>):{" "}
        <span data-testid="profile-counts">
          {c.facts} facts ({c.confirmed} confirmed, {c.guessed} guessed, {c.external} external),{" "}
          {c.other} other
        </span>
        ; <span data-testid="profile-budget">{v.budget}</span>.
      </p>
      {v.sections.map((s) => (
        <div key={s.facet} data-testid="profile-facet" data-facet={s.facet}>
          <h5>{s.facet}</h5>
          <ul>
            {s.rows.map((r) => (
              <li
                key={r.itemId}
                data-testid="profile-row"
                data-id={r.itemId}
                data-standing={r.standing}
              >
                <span className={`standing ${r.standing}`}>{r.standing}</span>{" "}
                <strong>{r.label}</strong>: {r.value}
                <br />
                <span className="muted">
                  {r.kind}, {r.validity}, {r.policy_id}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {v.empty.length > 0 && (
        <p className="muted" data-testid="profile-empty">
          Nothing under {v.empty.join(", ")}.
        </p>
      )}
      {v.other.length > 0 && (
        <div data-testid="profile-other">
          <h5>Not facts, by class</h5>
          <ul>
            {v.other.map((r) => (
              <li
                key={r.itemId}
                data-testid="profile-other-row"
                data-id={r.itemId}
                data-standing={r.standing}
              >
                <span className={`standing ${r.standing}`}>{r.standing}</span>{" "}
                <strong>{r.label}</strong>: {r.value}
                <br />
                <span className="muted">
                  {r.kind}, {r.validity}, {r.policy_id}; {r.problem}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.own && v.leftOut.length > 0 && (
        <div data-testid="profile-left-out">
          <h5>Left out, shown to you only</h5>
          <ul>
            {v.leftOut.map((l) => (
              <li key={l.itemId}>
                <code>{l.itemId}</code>: {l.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
