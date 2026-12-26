// The console with the frozen products, for their own browser tests alone
// (types.ts). Never shipped: `make ui` builds without it.
import {
  askHref,
  type ConsolePage,
  FROZEN_PAGES,
  parseAskRoute,
  parseProceduresRoute,
  parseTwinRoute,
} from "@engram/view";
import type { Actor, EngramClient } from "../api/index.ts";
import { Consent } from "../Consent.tsx";
import { Disclosures, ToldPanel } from "../Disclosures.tsx";
import { InterviewPanel } from "../Interview.tsx";
import { Procedures } from "../Procedures.tsx";
import { ProfilePanel } from "../Profile.tsx";
import { TwinAsk } from "../TwinAsk.tsx";
import { TwinProfile } from "../TwinProfile.tsx";
import { VoicePanel } from "../Voice.tsx";
import { QueueSections } from "./QueueSections.tsx";
import type { FrozenProducts } from "./types.ts";
import "./frozen.css";

function Page({ client, viewer, hash }: { client: EngramClient; viewer: Actor; hash: string }) {
  const twin = parseTwinRoute(hash);
  if (twin !== undefined)
    return (
      <TwinProfile
        key={`${viewer.id} ${twin.person ?? viewer.id}`}
        client={client}
        viewer={viewer}
        person={twin.person ?? viewer.id}
      />
    );
  const asking = parseAskRoute(hash);
  if (asking !== null)
    return (
      <TwinAsk
        key={`${viewer.id} ${asking.person ?? ""}`}
        client={client}
        viewer={viewer}
        person={asking.person}
      />
    );
  const procedures = parseProceduresRoute(hash);
  if (procedures !== null) return <Procedures client={client} viewer={viewer} route={procedures} />;
  if (hash === "#/consent") return <Consent key={viewer.id} client={client} viewer={viewer} />;
  return null;
}

/** Card TW6: a person scope's lane offers that person's twin profile, read as the viewer. */
function LaneTools({
  client,
  viewer,
  person,
}: {
  client: EngramClient;
  viewer: Actor;
  person: string;
}) {
  return (
    <div className="lane-tools" data-testid="lane-tools">
      <ProfilePanel
        key={`${viewer.id} ${person}`}
        client={client}
        viewer={viewer}
        person={person}
      />
      {/* Cards TW9 and TW19: the viewer's own lane offers the interview and their voice profile. */}
      {person === viewer.id && (
        <>
          <InterviewPanel key={`interview ${viewer.id}`} client={client} viewer={viewer} />
          <VoicePanel key={`voice ${viewer.id}`} client={client} viewer={viewer} />
        </>
      )}
    </div>
  );
}

/** Card TW43: a colleague's person lane links to Ask a twin for that person. */
const LaneLink = ({ person }: { person: string }) => (
  <a href={askHref(person)} data-testid="lane-ask" className="muted">
    Ask this twin
  </a>
);

export const FROZEN: FrozenProducts | null = {
  pages: FROZEN_PAGES as readonly ConsolePage[],
  Page,
  LaneTools,
  LaneLink,
  QueueSections,
  heldNote: (r) =>
    `your twin's answer to ${r.hold?.asker ?? ""}, held for your review: release, edit or decline it under Held answers`,
  Told: Disclosures,
  ToldPanel,
};
