// Card GV32b (ADR 0073, decision 17): the policy stamp. Under the plane
// option `governance: { record: true }` (PlaneDeps.governance), every event a
// call of that plane appends names the sha256 of the policy that decided it
// (MemoryEvent.policy_sha256, card GV32's schema change). createPlane runs
// each of the plane's calls inside `withPolicyStamp`, as it runs each in a
// reason context (reason-context.ts), and appendEvent (events.ts) reads the
// stamp of the running call. The stamp is an async context, so it follows a
// call into the write queue's task, a batch's commit and every promise the
// call makes; a call of a plane without the option, made inside a governed
// plane's call (a simulation's scratch plane), runs under no stamp, so it
// never borrows another policy's hash.
//
// The handle. Several of core's acts are called with a workspace's deps and
// not through its plane (an offboarding, a keyed fact, a finding's, a
// conflict's or a hold's resolution, the background adoption), so the opener
// of a governed workspace also stamps its log handle (stampHandle): an event
// appended through that handle outside any plane call names the policy the
// workspace decides with. A handle is one workspace's, under one policy.
//
// On any other handle, outside any plane call (pi's logFromSession, the
// runner's fixtures, the CLI's key rotation), nothing is stamped, and a
// research handle never sets the option, so every registered run's events
// are byte for byte as before.
import { AsyncLocalStorage } from "node:async_hooks";
import type { Db } from "./db/db.ts";

const stamp = new AsyncLocalStorage<{ sha: string | undefined }>();

const handles = new WeakMap<Db, string>();

/**
 * Stamps the log handle `db` of a governed workspace: every event appended
 * through it outside a plane call names `sha`, the sha256 of the policy the
 * workspace decides with.
 */
export function stampHandle(db: Db, sha: string): void {
  handles.set(db, sha);
}

/**
 * The policy sha256 an event appended through `db` now is stamped with, if
 * any: the running plane call's, or, outside one, the handle's own.
 */
export function stampedPolicy(db: Db): string | undefined {
  const running = stamp.getStore();
  return running === undefined ? handles.get(db) : running.sha;
}

/**
 * Runs `fn` under the stamp `sha` (undefined: no stamp). With no stamp asked
 * for and none in force it runs `fn` as it is, so a plane without the option
 * pays nothing.
 */
export function withPolicyStamp<T>(sha: string | undefined, fn: () => T): T {
  if (sha === undefined && stamp.getStore() === undefined) return fn();
  if (stamp.getStore()?.sha === sha) return fn();
  return stamp.run({ sha }, fn);
}
