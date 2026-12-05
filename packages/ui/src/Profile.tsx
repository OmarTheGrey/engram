// The twin profile panel (card TW6): on a person scope's lane, what that
// person's twin holds as the viewer may see it, read only. It asks
// POST /twin/profile as the viewer when opened (one read through the plane),
// and shows @engram/view's profileView of the answer: the facts by facet,
// confirmed apart from guessed, each with its kind, validity and admitting
// rule, then the scope's other items by class, and what the budget left out,
// which the plane names to the person alone. A waiting candidate shows what
// accepting it would do to its slot, and a time in "as of" reads the
// profile as it stood then, so a fact a later one closed shows again (card
// TW7). Card TW10's full profile screen, with its corrections, builds on it.
// Nothing here decides anything.
// Card TW40's review (F6): on the person's own profile, an agent's unseen
// opt-out of every write is a notice at the top, pointing at the consent page.
import {
  consentNotice,
  PROFILE_STANDINGS,
  type ProfileRow,
  type ProfileView,
  profileCounts,
  profileView,
  STANDING_WORDS,
} from "@engram/view";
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
  const [at, setAt] = useState("");
  const open = () => {
    setBusy(true);
    setError(null);
    fetchProfile(client, viewer, person, at.trim())
      .then(setAnswer)
      .catch((e) => setError(message(e)))
      .finally(() => setBusy(false));
  };
  return (
    <section className="profile" data-testid="profile-panel" data-person={person}>
      <button type="button" data-testid="profile-open" onClick={open} disabled={busy}>
        {answer === null ? "Twin profile" : "Read the twin profile again"}
      </button>{" "}
      <label>
        as of{" "}
        <input
          type="text"
          data-testid="profile-at"
          placeholder="now, or a time such as 2026-11-01T00:00:00Z"
          value={at}
          onChange={(e) => setAt(e.target.value)}
        />
      </label>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {answer !== null && <ProfileBody answer={answer} />}
    </section>
  );
}

function Rows({ rows, testid }: { rows: ProfileRow[]; testid: string }) {
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.itemId} data-testid={testid} data-id={r.itemId} data-standing={r.standing ?? ""}>
          {r.standing !== null && (
            <>
              <span className={`standing ${r.standing}`}>{r.standing}</span>{" "}
            </>
          )}
          <strong>{r.label}</strong>: {r.value}
          <br />
          <span className="muted">
            {r.kind}
            {r.scope === null ? "" : `, in ${r.scope}`}, {r.validity}
            {r.policy_id === null ? "" : `, ${r.policy_id}`}
            {r.problem === undefined ? "" : `; ${r.problem}`}
          </span>
          {r.corrects !== undefined && (
            <>
              <br />
              <span className="muted" data-testid="profile-corrects">
                {r.corrects}
              </span>
            </>
          )}
          {r.proposal !== undefined && (
            <>
              <br />
              <span className="muted" data-testid="profile-proposal">
                {r.proposal}
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function Listed({
  title,
  rows,
  testid,
}: {
  title: string;
  rows: ProfileView["leftOut"];
  testid: string;
}) {
  if (rows.length === 0) return null;
  return (
    <div data-testid={testid}>
      <h5>{title}</h5>
      <ul>
        {rows.map((l) => (
          <li key={l.itemId}>
            <code>{l.itemId}</code>: {l.reason}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProfileBody({ answer }: { answer: TwinProfileResponse }) {
  const v = profileView(answer.profile);
  const notice = consentNotice({ notices: answer.consent_notices ?? 0 });
  return (
    <div data-testid="profile-body">
      {notice !== null && (
        <p className="notice" role="status" data-testid="profile-consent-notice">
          {notice} <a href="#/consent">What is not recorded</a>
        </p>
      )}
      <p className="muted">
        {v.heading}, from one read through the plane (read{" "}
        <code data-testid="profile-read">{answer.profile.read_id}</code>
        {answer.profile.valid_at === answer.profile.at ? (
          ""
        ) : (
          <>
            , as of <span data-testid="profile-valid-at">{answer.profile.valid_at}</span>
          </>
        )}
        ): <span data-testid="profile-counts">{profileCounts(v)}</span>;{" "}
        <span data-testid="profile-budget">{v.budget}</span>.
      </p>
      <ul className="standings" data-testid="profile-standings">
        {PROFILE_STANDINGS.map((st) => (
          <li key={st} data-testid="profile-standing" data-standing={st} title={STANDING_WORDS[st]}>
            <span className={`standing ${st}`}>{st}</span>{" "}
            <span data-testid="profile-standing-count">{v.counts[st]}</span>
          </li>
        ))}
      </ul>
      {v.sections.map((s) => (
        <div key={s.facet} data-testid="profile-facet" data-facet={s.facet}>
          <h5>{s.facet}</h5>
          <Rows rows={s.rows} testid="profile-row" />
        </div>
      ))}
      {v.empty.length > 0 && (
        <p className="muted" data-testid="profile-empty">
          Nothing under {v.empty.join(", ")}.
        </p>
      )}
      {v.notes.length > 0 && (
        <div data-testid="profile-notes">
          <h5>Notes, no facet</h5>
          <Rows rows={v.notes} testid="profile-note-row" />
        </div>
      )}
      {v.waiting.length > 0 && (
        <div data-testid="profile-waiting">
          <h5>Waiting for you: your own candidates, not yet accepted</h5>
          <Rows rows={v.waiting} testid="profile-waiting-row" />
        </div>
      )}
      <Listed
        title="Left out by the budget, shown to you only"
        rows={v.leftOut}
        testid="profile-left-out"
      />
      <Listed
        title="Owned by someone else, shown to you only"
        rows={v.notOwned}
        testid="profile-not-owned"
      />
    </div>
  );
}
