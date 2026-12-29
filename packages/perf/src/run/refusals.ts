// Whether a press or an act was refused (card GV59b): a screen that says no
// has changed as one that says yes has, so what it says is looked at too. A
// refusal is no time unless its entry is there to be refused (Entry.refused,
// Answer.fails).

/** Whether an answer is a deny, wherever its route or its call puts the decision. */
export function denied(answer: unknown): boolean {
  const { decision, event, isError, block } = (answer ?? {}) as Record<string, unknown>;
  return (
    decision === "deny" ||
    (event as { decision?: unknown } | undefined)?.decision === "deny" ||
    block === true ||
    isError === true
  );
}

/**
 * What marks a failure on the terminal: the deny glyph, and a result's exit
 * code that is not 0, which stands apart from its meaning by two spaces as no
 * sentence of the help does. Each with the text after it, to the edge of its pane.
 */
const MARK = /(?:\u2717|\bexit [1-9]\d*(?= {2}|\s*$|\s*\u2502))[^\u2502]*/g;
/** The same on a Windows console without the glyph: an x that begins its line. A hint such as `x retire` begins one too, so only what the scout's screen lacks is one. */
const PLAIN =
  /(?:(?<=^|\u2502)[^\w\u2502]*x(?= \S)|\bexit [1-9]\d*(?= {2}|\s*$|\s*\u2502))[^\u2502]*/g;
/** What has the glyph and refuses nothing: a mark in force, the answer of why an item is not in a read, an item from outside. */
const STATES = /^\W*(x )?(in force|absent at|external)\b/;
const marked = (screen: string, mark: RegExp) =>
  screen
    .split("\n")
    .flatMap((line) => line.match(mark) ?? [])
    .map((m) => m.trim());
const words = (text: string) => text.replace(/[^A-Za-z0-9]+/g, " ").trim();

/**
 * The first failure a screen shows that the one before it did not; undefined
 * when there is none, or it matches `right`. With `scouted`, the screen the
 * same press gave in memory, where every glyph is drawn and none was a failure's.
 */
export function failure(
  was: string,
  now: string,
  right?: string,
  scouted?: string,
): string | undefined {
  const plain = /[\u2713\u2717\u25b8\u25c6]/.test(now) ? undefined : scouted;
  const before =
    plain === undefined
      ? marked(was, MARK).map(words)
      : [was, plain].flatMap((screen) => screen.split("\n")).map(words);
  // An overlay cuts a line where its edge is: what is left of one that was there is no new one.
  const known = (m: string) =>
    before.some((b) => (plain === undefined ? b.startsWith(words(m)) : b.includes(words(m))));
  return marked(now, plain === undefined ? MARK : PLAIN).find(
    (m) => !known(m) && !STATES.test(m) && (right === undefined || !new RegExp(right).test(m)),
  );
}

const tight = (line: string) => line.replace(/\s+/g, "");
/** Whether a letter that is a key of the screen was typed into a field of it instead: the field has it, and nothing else is new in its line. */
export function typed(was: string, now: string, key: string): boolean {
  if (!/^[!-~]$/.test(key)) return false;
  const before = was.split("\n");
  return now.split("\n").some((line, i) => {
    const [p, q] = [tight(before[i] ?? ""), tight(line)];
    if (q.length !== p.length + 1 || !/\[.*\]/.test(q)) return false;
    let at = 0;
    while (at < p.length && p[at] === q[at]) at++;
    return q[at] === key && q.slice(at + 1) === p.slice(at);
  });
}

/** The interface's last line when a key could not do what it is for: nothing chosen, nothing run, nothing there. */
const COULD_NOT =
  /^(nothing (has|is|to) |choose |the selected |the (server|gateway) is not |this result is no )|: not offered /;
export const couldNot = (notice: string) => COULD_NOT.test(notice);

/** One answer of the server to what a page asked. */
export interface Answered {
  method: string;
  path: string;
  status: number;
  text: string;
}

/** The first refusal among a page's answers: a status of 400 or more, a deny, or a deny of one of several. */
export function refusedBy(answers: readonly Answered[]): string | undefined {
  for (const { method, path, status, text } of answers) {
    const said = `${method} ${path} answered ${status}: ${text.replace(/\s+/g, " ").slice(0, 300)}`;
    if (status >= 400) return said;
    let data: Record<string, unknown> | null;
    try {
      data = JSON.parse(text) as Record<string, unknown> | null;
    } catch {
      continue;
    }
    const each = [data?.results, data?.outcomes].filter(Array.isArray).flat();
    if (denied(data) || each.some(denied)) return said;
  }
  return undefined;
}
