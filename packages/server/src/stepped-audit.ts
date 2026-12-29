// The audit statement's verification taken in steps (card GV59d4): what lets
// POST /audit/export say how far it is while a long log verifies, so the
// console's chain page has its first word at once and other requests are
// answered between two steps. A step is run only by a request, so nothing
// runs by itself: a check whose page was closed is dropped after IDLE_MS
// without a request, and one that ended is never used again.
//
// A check is one page's own. It answers an id, which the next request gives
// back; a request that gives none begins a new one. So no page is told that a
// log follows by a check begun before the page was opened, which cannot have
// seen an edit made since to an entry it had read (review of the card, B3). An
// id that is not known here, or was begun under another pinned key, begins
// anew as none does.
//
// What is kept is the walk and, of each event, what its counts take (core's
// AuditSteps): no word of an item.
import { randomUUID } from "node:crypto";
import { AuditSteps } from "@engram/core";
import { signatureCheck } from "./signature.ts";
import type { Workspace } from "./workspace.ts";

type Db = Workspace["deps"]["db"];

/** How long a check no request goes on with is kept. */
export const IDLE_MS = 30_000;
/** The checks a log keeps at once; the one longest without a request gives way, and its page begins anew. */
export const CHECKS_MOST = 16;

interface Kept {
  pin: string | undefined;
  steps: AuditSteps;
  idle: ReturnType<typeof setTimeout>;
}

/** The checks under way on a log, by their ids, the one asked longest ago first. */
const underWay = new WeakMap<Db, Map<string, Kept>>();

/** How many checks of `db` are under way. */
export const checksOf = (db: Db): number => underWay.get(db)?.size ?? 0;

/** How far a check is, and the id the next request goes on with it by. */
export interface AuditProgress {
  read: number;
  of: number;
  /** The events read for the counts, after every entry. */
  counted: number;
  check: string;
}

/**
 * Goes on with the check `id` of `db` under `pin` for about `ms`, or begins one:
 * how far it is, or the finished steps for auditStatement to end.
 */
export function stepAudit(
  db: Db,
  pin: string | undefined,
  ms: number,
  id?: string,
  clock: () => number = () => performance.now(),
): { progress: AuditProgress } | { steps: AuditSteps } {
  const checks = underWay.get(db) ?? new Map<string, Kept>();
  underWay.set(db, checks);
  const known = id === undefined ? undefined : checks.get(id);
  const kept = known?.pin === pin ? known : undefined;
  const check = kept === undefined || id === undefined ? randomUUID() : id;
  if (kept !== undefined) clearTimeout(kept.idle);
  // Out of the map while it runs: a step that throws leaves none behind.
  checks.delete(check);
  const until = clock() + ms;
  const steps =
    kept?.steps ??
    new AuditSteps(db, { verify: signatureCheck, ...(pin === undefined ? {} : { pin }) });
  const { done, read, of, counted } = steps.step(() => clock() >= until);
  if (done) return { steps };
  for (const [oldest, k] of checks) {
    if (checks.size < CHECKS_MOST) break;
    clearTimeout(k.idle);
    checks.delete(oldest);
  }
  const idle = setTimeout(() => checks.delete(check), IDLE_MS);
  idle.unref();
  checks.set(check, { pin, steps, idle });
  return { progress: { read, of, counted, check } };
}
