// The upstream's key taken out of everything an upstream says (card GV36):
// its errors, its whole replies and its streams. A server that echoes the
// request it got, in debugging output or in prose, would otherwise hand the
// operator's key to whoever asked.
//
// In a stream the key can come in pieces, one text field of one choice at a
// time. A field's redactor holds back whatever could be the key's beginning,
// down to one character, and lets it go when what follows says it is not. So
// a field's text, put together again, is its whole text redacted, however it
// was cut. A text that ends in more than half of the key, and at least
// MIN_KEY characters of it, ends in REDACTED; fewer may be a word.
//
// What it cannot catch, said in the README: a key written any other way than
// it is (another case, encoded, spaced, reversed), one spread over two fields
// or two choices, one that log probabilities spell out token by token, and
// one shorter than MIN_KEY, which is left alone since taking out a stand-in
// such as `ollama` would take out a word.

export const MIN_KEY = 8;
export const REDACTED = "***";
/** What may be shown of a beginning of the key that another text would otherwise come before. */
const SHORT = 4;

/** One field's text, redacted piece by piece. */
export interface FieldRedactor {
  /** Takes the next piece; gives what may be shown now. */
  push(piece: string): string;
  /** Nothing follows: gives what was held back, or REDACTED for enough of the key to tell (telling). */
  end(): string;
  /** Another text goes on before this one: gives what is held back when it is short, and goes on looking. */
  release(): string;
  /** Whether what came last may be the key's beginning. */
  readonly waiting: boolean;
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
  field: () => ({ push: (p) => p, end: () => "", release: () => "", waiting: false }),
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

  /** How much of the key `t` ends in. */
  const ending = (t: string) => {
    let k = 0;
    for (const c of t.slice(1 - key.length)) {
      while (k > 0 && c !== key[k]) k = fail[k - 1] as number;
      if (c === key[k]) k++;
    }
    return k;
  };
  const telling = (n: number) => n >= MIN_KEY && 2 * n > key.length;

  const text = (t: string) => {
    const out = t.includes(key) ? t.split(key).join(REDACTED) : t;
    const k = ending(out);
    return telling(k) ? out.slice(0, out.length - k) + REDACTED : out;
  };

  const value = (v: unknown): unknown => {
    if (typeof v === "string") return text(v);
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
    /** How much of the key the text so far ends in, and how much of that has been let go. */
    let matched = 0;
    let shown = 0;
    return {
      push(piece) {
        let out = "";
        for (const c of piece) {
          // A key is ASCII, so a character of two units matches nothing in it.
          while (matched > 0 && c !== key[matched]) {
            // Not the key after all: what no longer begins it is let go.
            const keep = fail[matched - 1] as number;
            const gone = matched - keep;
            out += key.slice(Math.min(shown, gone), gone);
            shown = Math.max(0, shown - gone);
            matched = keep;
          }
          if (c === key[matched]) matched++;
          else out += c;
          if (matched === key.length) {
            out += REDACTED;
            matched = 0;
            shown = 0;
          }
        }
        return out;
      },
      end() {
        const rest = telling(matched) ? REDACTED : key.slice(shown, matched);
        matched = 0;
        shown = 0;
        return rest;
      },
      release() {
        if (matched >= SHORT) return "";
        const rest = key.slice(shown, matched);
        shown = matched;
        return rest;
      },
      get waiting() {
        return matched > 0;
      },
    };
  };
  return { text, value: value as Redactor["value"], field };
}
