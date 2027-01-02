// Two cuts of a text in work that grows with its length alone (card GV66). The
// patterns they replace, `/=+$/` and `/<a>[\s\S]*?<\/a>/g`, look right and are
// not: the first reads a run again from each of its characters when something
// follows it, the second reads to the text's end from every beginning that
// nothing closes, so a text of one or the other held the process for minutes.

/** What a scan did, counted: a test bounds it by the text's length, never by a clock. */
export interface ScanSteps {
  n: number;
}

/** `text` without the run of `drop`'s characters it ends in: `text.replace(/[<drop>]+$/, "")`. */
export function withoutEnd(text: string, drop: string, steps: ScanSteps = { n: 0 }): string {
  let end = text.length;
  while (end > 0 && drop.includes(text[end - 1] as string)) {
    end--;
    steps.n++;
  }
  return text.slice(0, end);
}

/**
 * `text` without each span from an `open` to the first `close` after it, both
 * included: `text.replace(/<open>[\s\S]*?<close>/g, "")`. What an `open`
 * begins that nothing closes stays, and ends the search: nothing closes a
 * later one either.
 */
export function withoutSpans(
  text: string,
  open: string,
  close: string,
  steps: ScanSteps = { n: 0 },
): string {
  const find = (what: string, from: number) => {
    const at = text.indexOf(what, from);
    steps.n += (at === -1 ? text.length : at) - from + 1;
    return at;
  };
  let out = "";
  let from = 0;
  for (;;) {
    const at = find(open, from);
    const end = at === -1 ? -1 : find(close, at + open.length);
    if (end === -1) return out + text.slice(from);
    out += text.slice(from, at);
    from = end + close.length;
  }
}
