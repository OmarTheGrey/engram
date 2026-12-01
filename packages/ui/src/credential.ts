// The inspector's credential (card E8.8, after card E8.12's finding that the
// inspector sent none, so a server with credentials answered every call
// 401). The page is given a key, an API key `engram key create` printed or a
// token of the server's issuer, in its address as `#key=<credential>` or
// typed into the key field the page shows on a 401. It is held in memory
// only: the address loses the fragment at once (history.replaceState), and
// nothing writes it to localStorage, sessionStorage, a cookie or the page.
// Every call through the generated client sends it as a bearer credential
// (ADR 0042); the server binds the call's actor to it, as for any client.

/** Where the page keeps the credential while it is open. */
export interface KeyHolder {
  key: string | undefined;
}

const KEY = /^#key=([^&]*)(?:&(.*))?$/;

/**
 * The credential a location hash carries as `#key=<credential>`, and the
 * hash to put back without it (`#/` when nothing else followed).
 */
export function keyFromHash(hash: string): { key: string | undefined; rest: string } {
  const match = KEY.exec(hash);
  if (match === null) return { key: undefined, rest: hash };
  let key: string | undefined;
  try {
    key = decodeURIComponent(match[1] as string).trim();
  } catch {
    key = undefined;
  }
  const after = match[2];
  return { key: key === "" ? undefined : key, rest: after === undefined ? "#/" : `#${after}` };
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
