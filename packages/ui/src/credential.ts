// The inspector's credential (card E8.8, after card E8.12's finding that the
// inspector sent none, so a server with credentials answered every call
// 401). The page is given a key, an API key `engram key create` printed or a
// token of the server's issuer, as its whole address fragment `#key=<key>`,
// or typed into the key field the page shows on a 401. It is held in memory
// only: takeKey replaces the fragment with `#/` before the page renders or
// calls anything, and again on a hash change (a key pasted into an open
// page); nothing writes it to localStorage, sessionStorage, a cookie or the
// page. A key given in the address is still kept in the browser's own history
// (review finding E8.8-5), so the key field is the better way, and a key
// given in the address should expire soon. Every call through the generated
// client sends it as a bearer credential (ADR 0042); the server binds the
// call's actor to it, as for any client.

/** Where the page keeps the credential while it is open. */
export interface KeyHolder {
  key: string | undefined;
}

const PREFIX = "#key=";

/**
 * The credential a location hash carries when the whole hash is
 * `#key=<credential>`; undefined for any other hash, and for an empty or
 * malformed one.
 */
export function keyFromHash(hash: string): string | undefined {
  if (!hash.startsWith(PREFIX)) return undefined;
  try {
    const key = decodeURIComponent(hash.slice(PREFIX.length)).trim();
    return key === "" ? undefined : key;
  } catch {
    return undefined;
  }
}

/** What takeKey reads and rewrites: the page's location and history. */
export interface Address {
  location: Pick<Location, "hash" | "pathname" | "search">;
  history: Pick<History, "replaceState">;
}

/**
 * Takes a `#key=` fragment into `holder` and replaces it with `#/` in the
 * address, without a navigation; true when the hash was one. Any hash that
 * starts `#key=` leaves the address, a malformed one too.
 */
export function takeKey(holder: KeyHolder, address: Address): boolean {
  const { location, history } = address;
  if (!location.hash.startsWith(PREFIX)) return false;
  const key = keyFromHash(location.hash);
  history.replaceState(null, "", `${location.pathname}${location.search}#/`);
  if (key !== undefined) holder.key = key;
  return true;
}

/** A fetch that sends the holder's credential, when it has one, as `Authorization: Bearer`. */
export function withKey(
  holder: KeyHolder,
  send: (request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return (request) => {
    if (holder.key === undefined) return send(request);
    const headers = new Headers(request.headers);
    headers.set("authorization", `Bearer ${holder.key}`);
    return send(new Request(request, { headers }));
  };
}
