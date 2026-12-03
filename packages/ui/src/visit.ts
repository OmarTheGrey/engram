// The diff screen's last visit (card E8.10), kept in this browser only: the
// time the viewer's last comparison of a scope up to now was judged at. Every
// read and write is guarded, so a browser that keeps nothing, or refuses
// storage outright, starts from the server's default (a day before its
// clock). Which visit is kept is @engram/view's visitToRemember.
import { lastVisitKey } from "@engram/view";

/** The storage to use, behind a getter: reading `window.localStorage` may itself throw. */
export type StorageOf = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const browserStorage: StorageOf = () => window.localStorage;

/** The viewer's last visit to a scope's diff, or null when none is kept or storage is refused. */
export function readVisit(storage: StorageOf, viewer: string, scope: string): string | null {
  try {
    return storage().getItem(lastVisitKey(viewer, scope));
  } catch {
    return null;
  }
}

/** Keeps `at` as the last visit, or forgets it when `at` is null; a refused storage keeps nothing. */
export function writeVisit(
  storage: StorageOf,
  viewer: string,
  scope: string,
  at: string | null,
): void {
  try {
    if (at === null) storage().removeItem(lastVisitKey(viewer, scope));
    else storage().setItem(lastVisitKey(viewer, scope), at);
  } catch {
    // Nothing kept: the next visit starts from the server's default.
  }
}
