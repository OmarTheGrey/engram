// The upstream's key taken out of everything an upstream says (card GV36):
// its errors, its whole replies and its streams. A server that echoes the
// request it got, in debugging output or in prose, would otherwise hand the
// operator's key to whoever asked.
//
// In a stream the key can come in pieces, one text field of one choice at a
// time. A field's redactor holds back whatever could be the key's beginning,
// down to one character, and lets it go when what follows says it is not. So
// a field's text, put together again, is its whole text redacted, however it
// was cut.
//
// What it cannot catch, said in the README: a key written any other way than
// it is (another case, encoded, spaced, reversed), one spread over two fields
// or two choices, one that log probabilities spell out token by token, and
// one shorter than MIN_KEY, which is left alone since taking out a stand-in
// such as `ollama` would take out a word.

export const MIN_KEY = 8;
export const REDACTED = "***";

/** One field's text, redacted piece by piece. */
export interface FieldRedactor {
  /** Takes the next piece; gives what may be shown now. */
  push(piece: string): string;
  /** Nothing follows: gives what was held back. */
  end(): string;
}

export interface Redactor {
  /** `text` whole, every occurrence of the key replaced. */
  text(text: string): string;
  /** Every string of a JSON value, names included; the same value when nothing changed. */
  value<T>(value: T): T;
  field(): FieldRedactor;
}

const NONE: Redactor = {
  text: (t) => t,
  value: (v) => v,
  field: () => ({ push: (p) => p, end: () => "" }),
};

/** For each prefix of `key`, the longest shorter prefix it ends in (Knuth, Morris and Pratt). */
function failures(key: string): number[] {
  const f = [0];
  for (let i = 1, k = 0; i < key.length; i++) {
    while (k > 0 && key[i] !== key[k]) k = f[k - 1] as number;
    if (key[i] === key[k]) k++;
    f.push(k);
  }
  return f;
}

/** A redactor of `key`; one that changes nothing when there is no key, or it is too short to look for. */
export function redactorOf(key: string | undefined): Redactor {
  if (key === undefined || key.length < MIN_KEY) return NONE;
  const fail = failures(key);

  const text = (t: string) => t.split(key).join(REDACTED);

  const value = (v: unknown): unknown => {
    if (typeof v === "string") return v.includes(key) ? text(v) : v;
    if (Array.isArray(v)) {
      const out = v.map(value);
      return out.some((x, i) => x !== v[i]) ? out : v;
    }
    if (typeof v !== "object" || v === null) return v;
    const entries = Object.entries(v);
    const out = entries.map(([k, x]) => [text(k), value(x)] as const);
    return out.some(([k, x], i) => k !== entries[i]?.[0] || x !== entries[i]?.[1])
      ? Object.fromEntries(out)
      : v;
  };

  const field = (): FieldRedactor => {
    /** How much of the key the text so far ends in: what is held back. */
    let matched = 0;
    return {
      push(piece) {
        let out = "";
        for (const c of piece) {
          // A key is ASCII, so a character of two units matches nothing in it.
          while (matched > 0 && c !== key[matched]) {
            // Not the key after all: what no longer begins it is let go.
            const keep = fail[matched - 1] as number;
            out += key.slice(0, matched - keep);
            matched = keep;
          }
          if (c === key[matched]) matched++;
          else out += c;
          if (matched === key.length) {
            out += REDACTED;
            matched = 0;
          }
        }
        return out;
      },
      end() {
        const rest = key.slice(0, matched);
        matched = 0;
        return rest;
      },
    };
  };
  return { text, value: value as Redactor["value"], field };
}
