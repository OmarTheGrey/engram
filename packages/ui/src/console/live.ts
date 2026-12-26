// What keeps a console page current (card GV24's review): the shell's Refresh,
// which every page takes as a number its loads depend on, so nothing typed on
// the page is lost; when the server last answered, which the shell shows as
// the page's "as of" time; and useLatest, which tells an answer that came
// late from the newest one asked for.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";

/** The shell's Refresh: a number that grows with each press. */
export const RefreshContext = createContext(0);

/** The Refresh number: name it among an effect's dependencies to load again when it grows. */
export const useRefresh = (): number => useContext(RefreshContext);

/** Clears a page's failure when Refresh is pressed: what is asked again has not failed yet. */
export function useClearOnRefresh(clear: (nothing: null) => void): void {
  const refresh = useRefresh();
  useEffect(() => {
    void refresh;
    clear(null);
  }, [refresh, clear]);
}

/**
 * For a load an act starts (a form sent, a scope chosen): call it when the
 * load starts, and what it returns says whether that load is still the newest
 * one, so an answer that comes late never replaces a newer one.
 */
export function useLatest(): () => () => boolean {
  const newest = useRef(0);
  return useCallback(() => {
    newest.current++;
    const mine = newest.current;
    return () => mine === newest.current;
  }, []);
}

/** When the server last answered a call of this page, or null before it has. */
export interface Answered {
  mark(at: Date): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
  read(): string | null;
}

export function createAnswered(): Answered {
  let at: string | null = null;
  const listeners = new Set<() => void>();
  const set = (next: string | null) => {
    at = next;
    for (const l of listeners) l();
  };
  return {
    mark: (d) => set(d.toISOString()),
    clear: () => set(null),
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read: () => at,
  };
}

export const useAnswered = (a: Answered): string | null =>
  useSyncExternalStore(a.subscribe, a.read, a.read);

/** The server gave no answer at all: it is down, or not at this address. */
export class UnreachableError extends Error {
  constructor() {
    super(
      "The server is not answering. Check that engram serve is running at this address, then press Refresh.",
    );
    this.name = "UnreachableError";
  }
}

/** A fetch that marks each answer's time, and throws UnreachableError when there is none. */
export function withAnswered(
  answered: Answered,
  send: (request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    let response: Response;
    try {
      response = await send(request);
    } catch {
      throw new UnreachableError();
    }
    if (response.ok) answered.mark(new Date());
    return response;
  };
}
