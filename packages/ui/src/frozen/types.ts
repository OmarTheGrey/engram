// What the frozen products add to the console when a build has them (ADR
// 0072: Twin and Distill are frozen; the lead's words of 2026-12-26 take them
// out of the console). The console is Engram Govern. `#frozen` is off.ts,
// null, in every build but one: `vite build --mode frozen` resolves it to
// on.tsx, whose bundle their own browser tests run on. Nothing outside this
// folder names a frozen page.
import type { ConsolePage } from "@engram/view";
import type { ReactNode } from "react";
import type {
  Actor,
  DisclosureRecord,
  EngramClient,
  GateResponse,
  QueuedRequest,
} from "../api/index.ts";

export interface QueueSectionsProps {
  client: EngramClient;
  viewer: Actor;
  requests: readonly QueuedRequest[];
  /** Bumped after any act, so a list is read again. */
  reload: number;
  onActed: () => void;
  onProblem: (p: string | null) => void;
  /** Runs one decision of the queue's own kind and shows its outcome. */
  onDecide: (itemId: string, call: Promise<GateResponse>) => void;
}

export interface FrozenProducts {
  /** Their pages, after the console's own. */
  pages: readonly ConsolePage[];
  /** The frozen page an address names, or nothing. */
  Page: (p: { client: EngramClient; viewer: Actor; hash: string }) => ReactNode;
  /** What a person scope's lane offers. */
  LaneTools: (p: { client: EngramClient; viewer: Actor; person: string }) => ReactNode;
  LaneLink: (p: { person: string }) => ReactNode;
  /** The approval queue's further sections, and what a request decided in one says. */
  QueueSections: (p: QueueSectionsProps) => ReactNode;
  heldNote: (r: QueuedRequest) => string;
  /** Who was told, with the asks and the answers. */
  Told: (p: { client: EngramClient; viewer: Actor }) => ReactNode;
  ToldPanel: (p: {
    itemId: string;
    onTold: (itemId: string) => Promise<DisclosureRecord>;
  }) => ReactNode;
}
