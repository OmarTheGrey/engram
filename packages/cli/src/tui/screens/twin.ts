// The twin profile screen (card TW10, docs/design/tui.md 8.32): `engram twin
// profile` with its acts, the terminal interface's twin of the inspector's
// `#/twin`. What a person's twin holds, by facet, confirmed apart from
// guessed, each line with its source and who can read it, and on the
// person's own lines the acts card TW10 names, each the plain command it is,
// asked about before it runs and decided by the plane:
//
//   e  correct   engram write --facet <f> --key <k> --content <value>  (card TW7's keyed write)
//   x  retire    engram read --item <id>, then engram write --file <next version, retired>
//   m  confirm   engram twin confirm <id>                              (card TW8)
//   w  withhold  engram withhold set --item <id>                       (card TW11)
//   u  release   engram withhold release <withhold id>                 (card TW11)
//
// After the read and after each act the screen asks the plane who can read
// each line (`engram who-can-read <id>`) and, on the person's own profile,
// what they hold back (`engram withhold list`): looks that append nothing,
// run as the router's peeks, so they are neither asked about nor listed in
// the session's summary. @engram/view's twinScreen arranges the answers, as
// the inspector's page does; nothing here decides.
//
// A retire writes the item's next version as `engram write --file` writes
// it: the screen reads the item by its id, writes its next version, retired,
// to a JSON file in a folder of its own under the OS temp folder, made only
// after the person said yes and removed once the write ran (card TW10's fix
// pass), and runs the write naming that file
// (docs/log/2026-12-08-tw10-decision-tui-retire-file.md). A version the plane
// returns that is not the one the screen showed refuses the retire before any
// write. Every word the plane gave is drawn through oneLine, which removes
// terminal sequences: a grantee's name is any string core accepts.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  MemoryItem,
  ReadResponse,
  TwinProfileResponse,
  WhoCanReadAnswer,
  WithholdListResponse,
} from "@engram/sdk";
import {
  actQuestion,
  askedLines,
  correctionOf,
  retireOf,
  TWIN_ACT_WORDS,
  type TwinAct,
  type TwinLine,
  type TwinScreenView,
  twinLines,
  twinScreen,
} from "@engram/view";
import { parse } from "../../commands.ts";
import { type CommandSpec, command, parseOptions, type Values } from "../../registry.ts";
import { TextField } from "../fields.ts";
import { Form } from "../forms.ts";
import { cut, para } from "../layout.ts";
import type { RunResult } from "../runner.ts";
import type { CommandRow, Ctx } from "../screen.ts";
import { ProfileScreen } from "./profile.ts";
import {
  answerOf,
  decisionHead,
  errorLines,
  oneLine,
  type Stop,
  viewerOf,
  windowOf,
} from "./rich.ts";

const PROFILE_ROUTE = /\/api\/v1\/twin\/profile$/;
const WHO_ROUTE = /\/api\/v1\/who-can-read\/item$/;
const HELD_ROUTE = /\/api\/v1\/withholds$/;
const ONE_ROUTE = /\/api\/v1\/read\/[^/]+$/;

/** The key of each act on this screen, as the key table binds it. */
export const TWIN_KEYS: Readonly<Record<TwinAct, string>> = {
  correct: "e",
  retire: "x",
  confirm: "m",
  withhold: "w",
  release: "u",
};
/** The key table's action for each act (./keys.ts). */
const ACTION_OF: Readonly<Record<string, TwinAct>> = {
  "twin-correct": "correct",
  "twin-retire": "retire",
  "twin-confirm": "confirm",
  "twin-withhold": "withhold",
  "twin-release": "release",
};

/** What an act ran and what the plane answered, for the screen's last line and its command row. */
interface Done {
  act: TwinAct;
  itemId: string;
  spec: CommandSpec;
  result: RunResult;
}

export class TwinScreen extends ProfileScreen {
  private selected = 0;
  private start = 0;
  /** Who can read each line and what is held back, as the last looks answered. */
  private readers = new Map<string, WhoCanReadAnswer>();
  private heldList: WithholdListResponse | null = null;
  /** The line being corrected, while its value field is open. */
  private correcting: TwinLine | undefined;
  private done: Done | undefined;
  /** The act's command shows in the command row until the person moves on. */
  private showDone = false;
  private problem: string | undefined;

  constructor(
    spec: CommandSpec,
    ctx: Ctx,
    values: Values = {},
    positionals: readonly string[] = [],
  ) {
    super(spec, ctx, values, positionals);
    this.extras.set("value", new TextField(""));
  }

  override title(): string {
    return "Twin profile";
  }

  /** The screen's view of the last answer, with what the looks answered; undefined before a read. */
  view(): TwinScreenView | undefined {
    const a = answerOf<TwinProfileResponse>(this.result, PROFILE_ROUTE);
    return a === undefined
      ? undefined
      : twinScreen(a, { readers: this.readers, withholds: this.heldList });
  }

  private lines(): TwinLine[] {
    const v = this.view();
    return v === undefined ? [] : twinLines(v);
  }

  private chosen(): TwinLine | undefined {
    const all = this.lines();
    this.selected = Math.max(0, Math.min(this.selected, all.length - 1));
    return all[this.selected];
  }

  override stops(): Stop[] {
    const base = super.stops().filter((s) => s.id !== "result");
    return [
      ...base,
      ...(this.lines().length === 0 ? [] : [{ kind: "list", id: "lines" } as Stop]),
      ...(this.correcting === undefined ? [] : [{ kind: "field", id: "value" } as Stop]),
    ];
  }

  /** Reads the profile, then asks who can read each line and what is held back. */
  protected override async ask(ctx: Ctx, argv?: readonly string[]): Promise<void> {
    const keep = this.chosen()?.itemId;
    await super.ask(ctx, argv);
    this.settle(keep);
    await this.look(ctx);
  }

  /** The selection follows its line when it is still there; before the looks, as the person goes on during them. */
  private settle(keep: string | undefined): void {
    const at = this.lines().findIndex((l) => l.itemId === keep);
    if (at >= 0) this.selected = at;
    if (this.lines().length > 0) this.focusOn("lines");
  }

  /** The looks that append nothing: who can read each line, and what the person holds back. */
  private async look(ctx: Ctx): Promise<void> {
    this.readers = new Map();
    this.heldList = null;
    const of = this.result;
    const a = answerOf<TwinProfileResponse>(of, PROFILE_ROUTE);
    if (a === undefined) return;
    for (const line of askedLines(twinScreen(a))) {
      const plan = this.plan(ctx, "who-can-read", [line.itemId]);
      if (typeof plan === "string") continue;
      const answer = answerOf<WhoCanReadAnswer>(await ctx.peek(plan.argv), WHO_ROUTE);
      // The profile was read again meanwhile, and looks for itself.
      if (this.result !== of) return;
      if (answer !== undefined) this.readers.set(line.itemId, answer);
    }
    if (a.profile.reader === a.profile.person) {
      const plan = this.plan(ctx, "withhold list", []);
      if (typeof plan === "string") return;
      const held = answerOf<WithholdListResponse>(await ctx.peek(plan.argv), HELD_ROUTE);
      if (this.result === of) this.heldList = held ?? null;
    }
  }

  /** A registry command's argument vector from its arguments, checked by the CLI's own checks. */
  private plan(
    ctx: Ctx,
    name: string,
    args: readonly string[],
    check = true,
  ): { spec: CommandSpec; argv: string[]; values: Values } | string {
    const spec = command(name) as CommandSpec;
    const typed = parse([...args], parseOptions(spec), spec.allowPositionals);
    const form = new Form(spec, ctx.ws, typed.values as Values, typed.positionals);
    const [error] = check ? form.validate(ctx.ws, ctx.io) : [];
    if (error !== undefined) return error.message;
    return { spec, argv: form.argv(ctx.ws), values: form.flagValues() as Values };
  }

  /** Runs one act's command through the router's confirmation; then the profile again. */
  private async act(ctx: Ctx, act: TwinAct, line: TwinLine): Promise<void> {
    this.problem = undefined;
    const question = actQuestion(act, line);
    let run: { name: string; args: string[] } | string;
    switch (act) {
      case "correct": {
        const request = correctionOf(line, this.extras.get("value")?.value ?? "");
        if (typeof request === "string") {
          this.problem = request;
          return;
        }
        const value = request.fact.value;
        run = {
          name: "write",
          args: [
            "--facet",
            request.fact.facet,
            "--key",
            request.fact.key,
            "--content",
            typeof value === "string" ? value : value.join("\n"),
          ],
        };
        break;
      }
      case "retire": {
        const retired = await this.retire(ctx, line, question);
        if (typeof retired === "string") this.problem = retired;
        else if (retired !== undefined) {
          this.done = retired;
          await this.reread(ctx);
          this.showDone = true;
        }
        return;
      }
      case "confirm":
        run = { name: "twin confirm", args: [line.itemId] };
        break;
      case "withhold":
        run = { name: "withhold set", args: ["--item", line.itemId] };
        break;
      case "release": {
        const held = line.withheld.find((w) => w.releasable);
        run =
          held === undefined
            ? "nothing on this line is held back by a withhold you can lift"
            : { name: "withhold release", args: [held.id] };
        break;
      }
    }
    if (typeof run === "string") {
      this.problem = run;
      return;
    }
    const plan = this.plan(ctx, run.name, run.args);
    if (typeof plan === "string") {
      this.problem = plan;
      return;
    }
    const sent = this.extras.get("value")?.value;
    const result = await ctx.act(plan.spec, plan.argv, plan.values, [
      question,
      `${TWIN_ACT_WORDS[act].route}: the plane decides it and records the decision with its rule. The profile is then read again, as you, with the same command.`,
    ]);
    if (result === undefined) return;
    this.done = { act, itemId: line.itemId, spec: plan.spec, result };
    // A correction typed on, or begun on another line, while this one ran stays.
    const same = this.correcting === line && this.extras.get("value")?.value === sent;
    if (act === "correct" && same) {
      this.correcting = undefined;
      this.extras.get("value")?.set("");
    }
    await this.reread(ctx);
    this.showDone = true;
  }

  /**
   * The profile read again after an act, with the command it was read with:
   * the act's confirmation said so, so it is not asked again (a read with a
   * store folder would otherwise ask each time).
   */
  private async reread(ctx: Ctx): Promise<void> {
    let keep: string | undefined;
    await this.taking(ctx, async () => {
      const result = await ctx.runNow(this.rerunLine(ctx));
      keep = this.chosen()?.itemId;
      return result;
    });
    this.top = 0;
    this.settle(keep);
    await this.look(ctx);
  }

  /**
   * A retire, asked once: the item read by its id as the actor (`engram read
   * --item`), its next version, retired, written to a file of its own, and
   * `engram write --file` naming that file. Both commands are shown before
   * either runs, and both are in the session's summary. What ran, undefined
   * when cancelled, or a problem in words.
   */
  private async retire(
    ctx: Ctx,
    line: TwinLine,
    question: string,
  ): Promise<Done | string | undefined> {
    if (ctx.working()) return undefined;
    const read = this.plan(ctx, "read --item", [line.itemId]);
    if (typeof read === "string") return read;
    const yes = await ctx.confirm({
      title: "Retire this line?",
      lines: [
        question,
        `Two commands run as ${oneLine(viewerOf(ctx)?.id ?? "you")}: the item is read by its id (with a store folder, its sweep and adoption run first, as every read's do), then, if it is still the version shown (${line.version}), its next version, retired, is written through the write gate, which decides it (${TWIN_ACT_WORDS.retire.route}), with engram write --file from a file this screen makes in the OS temp folder and removes once the write ran.`,
        `$ ${ctx.shown(read.argv)}`,
        "The profile is then read again, as you, with the same command.",
      ],
      action: "Retire",
    });
    if (!yes) return undefined;
    const got = await ctx.runNow(read.argv);
    const next = retireOf(
      line,
      answerOf<ReadResponse>(got, ONE_ROUTE)?.items.find((i: MemoryItem) => i.id === line.itemId) ??
        null,
    );
    if (typeof next === "string") return next;
    // The folder exists only while the write runs: the item's whole content is in it.
    const folder = mkdtempSync(join(tmpdir(), "engram-tui-retire-"));
    try {
      const file = join(folder, `${line.itemId}.retired.json`);
      // The file is written now, so the form is checked by the CLI when it runs.
      const write = this.plan(ctx, "write", ["--file", file], false);
      if (typeof write === "string") return write;
      writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
      const result = await ctx.runNow(write.argv);
      return { act: "retire", itemId: line.itemId, spec: write.spec, result };
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  protected override async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    this.problem = undefined;
    if (name !== "copy") this.showDone = false;
    const act = ACTION_OF[name];
    if (act !== undefined) {
      const line = this.chosen();
      if (line === undefined || stop?.id !== "lines") {
        ctx.say("tab to the lines first: an act is on the selected line");
        return true;
      }
      if (this.view()?.asOf != null) {
        ctx.say(
          "no act on a profile read as of another time: an act is made now; clear the time and read again",
        );
        return true;
      }
      if (!line.acts.includes(act)) {
        ctx.say(
          this.view()?.own === true
            ? `${TWIN_ACT_WORDS[act].label}: not offered on this line (${line.acts.length === 0 ? "none is" : `it offers ${line.acts.join(", ")}`})`
            : "nothing to act on: this is not your own twin",
        );
        return true;
      }
      if (act === "correct") {
        this.correcting = line;
        this.extras.get("value")?.set("");
        this.focusOn("value");
        return true;
      }
      await this.act(ctx, act, line);
      return true;
    }
    if (stop?.id === "value") {
      if (name === "accept" || name === "submit") {
        if (this.correcting !== undefined) await this.act(ctx, "correct", this.correcting);
        return true;
      }
      if (name === "back") {
        this.correcting = undefined;
        this.focusOn("lines");
        return true;
      }
    }
    if (stop?.id === "lines") {
      const n = this.lines().length;
      switch (name) {
        case "up":
        case "down":
          this.selected = Math.max(0, Math.min(n - 1, this.selected + (name === "up" ? -1 : 1)));
          return true;
        case "first":
          this.selected = 0;
          return true;
        case "last":
          this.selected = n - 1;
          return true;
        case "page-up":
        case "page-down":
          this.selected = Math.max(
            0,
            Math.min(n - 1, this.selected + (name === "page-up" ? -5 : 5)),
          );
          return true;
        case "accept":
        case "toggle":
          return true;
      }
    }
    return super.onKey(name, ctx, stop);
  }

  override command(ctx: Ctx): CommandRow {
    const d = this.done;
    if (this.showDone && d !== undefined)
      return {
        argv: d.result.argv,
        exit: d.result.code,
        note: "(the profile was read again after it)",
      };
    return super.command(ctx);
  }

  protected override ownHints(): string {
    const line = this.chosen();
    const acts = line?.acts ?? [];
    const keys = acts.map((a) => `${TWIN_KEYS[a]} ${a}`).join("  ");
    return `${keys === "" ? "" : `${keys}  `}enter read  tab fields, lines  up down select  J json`;
  }

  /** The words for who can read a line, as the looks answered; drawn, never read. */
  private readersText(line: TwinLine): string {
    const r = line.readers;
    if (r === null) return "who can read it: not told";
    if (r.closed !== null) return `${oneLine(r.summary)} (${oneLine(r.closed.policyId)})`;
    return oneLine(r.summary);
  }

  protected override body(ctx: Ctx, width: number, height: number): string[] {
    const t = ctx.theme;
    const out = this.headLines(ctx, width);
    const r = this.result;
    if (r === undefined || this.edited) {
      if (r === undefined)
        out.push(
          "",
          ...para(
            "Enter reads what a person's twin holds about them, as you: the facts by facet, your own words apart from the twin's guesses, each with its source and who can read it. On your own twin, e corrects, x retires, m confirms a guess and w withholds the selected line; each is its plain command, asked first and decided by the plane. A colleague's twin shows only what was granted to you.",
            width,
          ),
        );
      return out;
    }
    const v = this.view();
    if (v === undefined) {
      out.push("", decisionHead(t, this.command_, r), "", ...errorLines(r, width));
      return out;
    }
    const audience =
      v.audience.length === 0
        ? `read by nobody but ${v.own ? "you" : oneLine(v.person)}`
        : v.audience
            .map((a) => `read by ${oneLine(a.who)}: ${a.lines} line${a.lines === 1 ? "" : "s"}`)
            .join("; ");
    const head = [
      cut(` ${t.bold(oneLine(v.heading))}  ${oneLine(v.counts)}`, width),
      cut(
        `   ${audience}${v.withheldCount > 0 ? `; ${v.withheldCount} held back` : ""}${v.paused ? "; paused" : ""}`,
        width,
      ),
      cut(
        `   read ${oneLine(v.readId)}${v.asOf === null ? "" : `, as of ${oneLine(v.asOf)}`}; ${oneLine(v.budget)}`,
        width,
      ),
    ];
    // The list: a facet heading, then each line on two rows; the selection kept in view.
    // The rows drawn, and beside them which line each row belongs to (null for a heading).
    const rowsOf: string[] = [];
    const rowLine: (number | null)[] = [];
    const all = twinLines(v);
    const chosen = this.chosen();
    const onList = this.current()?.id === "lines";
    const mark = (l: TwinLine) =>
      l.badge === "confirmed"
        ? t.status("ok", "confirmed")
        : l.badge === "guessed"
          ? t.status("ask", "guessed  ")
          : l.badge === "external"
            ? t.status("deny", "external ")
            : l.badge === "adopted"
              ? t.status("info", "adopted  ")
              : t.status("skip", l.badge.padEnd(9));
    let facet: string | null | undefined;
    all.forEach((l, i) => {
      const group =
        l.group === "fact" ? l.facet : l.group === "note" ? "notes, no facet" : "waiting for you";
      if (group !== facet) {
        facet = group;
        rowsOf.push(cut(` ${t.bold(String(group))}`, width));
        rowLine.push(null);
      }
      const at = l.itemId === chosen?.itemId;
      const held = l.withheld.length > 0 || l.readers?.closed != null;
      const first = cut(
        ` ${at ? ">" : " "} ${mark(l)}  ${oneLine(l.label)}: ${oneLine(l.value)}${held ? `  ${t.status("warn", "withheld")}` : ""}`,
        width,
      );
      rowsOf.push(at && onList ? t.reverse(first) : first);
      rowLine.push(i);
      rowsOf.push(cut(`       ${oneLine(l.source)} · ${this.readersText(l)}`, width));
      rowLine.push(i);
      for (const n of l.notes)
        if (n.startsWith("confirms") || n.startsWith("corrects")) {
          rowsOf.push(cut(`       ${oneLine(n)}`, width));
          rowLine.push(i);
        }
    });
    if (v.empty.length > 0) {
      rowsOf.push(cut(`   nothing under ${oneLine(v.empty.join(", "))}`, width));
      rowLine.push(null);
    }
    // Below the list: the selected line's detail, its acts, the correction field, the last act.
    const foot: string[] = [];
    if (chosen !== undefined) {
      foot.push(
        cut(
          ` selected ${oneLine(chosen.itemId)}: ${chosen.kind}${chosen.scope === null ? "" : `, in ${oneLine(chosen.scope)}`}, ${oneLine(chosen.validity)}${chosen.policyId === null ? "" : `, ${oneLine(chosen.policyId)}`}`,
          width,
        ),
      );
      foot.push(
        cut(
          chosen.acts.length === 0
            ? v.own && v.asOf !== null
              ? "   no act on a profile read as of another time: an act is made now"
              : v.own
                ? "   no act on this line"
                : "   nothing to act on: only its owner changes it"
            : `   ${chosen.acts.map((a) => `${TWIN_KEYS[a]} ${a}`).join("   ")}   (each asks first; the plane decides)`,
          width,
        ),
      );
    }
    if (this.correcting !== undefined)
      foot.push(
        this.extraRow(
          ctx,
          "value",
          "Correct to",
          width,
          `${this.correcting.label}, now ${oneLine(this.correcting.value)}; enter writes it, esc cancels`,
        ),
      );
    if (this.problem !== undefined) foot.push(...para(t.status("fail", this.problem), width));
    const d = this.done;
    if (d !== undefined) foot.push(...this.doneLines(ctx, d, width));
    // Two blank rows around the head, one before the foot, and one for the "more rows" line.
    const room = Math.max(3, height - out.length - head.length - foot.length - 4);
    const first = rowLine.indexOf(this.selected);
    const last = rowLine.lastIndexOf(this.selected);
    this.start = windowOf(Math.max(0, last), rowsOf.length, room, this.start);
    // Scrolled up to a line, the window shows its facet's heading too.
    if (first >= 0 && first < this.start)
      this.start = first > 0 && rowLine[first - 1] === null ? first - 1 : first;
    out.push("", ...head, "", ...rowsOf.slice(this.start, this.start + room));
    if (rowsOf.length > this.start + room)
      out.push(
        cut(`   ${t.glyphs.open} ${rowsOf.length - this.start - room} more rows: down`, width),
      );
    out.push("", ...foot);
    return out;
  }

  /** The last act's lines: what it did, the plane's decision with its rule, and its reason. */
  private doneLines(ctx: Ctx, d: Done, width: number): string[] {
    const t = ctx.theme;
    const calls = d.result.calls;
    const last = calls.at(-1)?.body as
      | {
          decision?: string;
          message?: string;
          outcome?: string;
          event?: { decision: string; policy_id: string; reason: string } | null;
        }
      | undefined;
    const decision =
      last?.event?.decision ?? last?.decision ?? (d.result.code === 0 ? "allow" : "deny");
    const policy = last?.event?.policy_id ?? "";
    const kind = decision === "allow" ? "allow" : decision === "ask" ? "ask" : "deny";
    // The plane's own words, whole and wrapped: a keyed write's or a confirmation's message,
    // then its event's reason (fix pass: a reason is never cut).
    const message = last?.message;
    const said = message === undefined ? [] : para(oneLine(message), width, "   ");
    const why = last?.event == null ? [] : para(oneLine(last.event.reason), width, "   ");
    return [
      cut(
        ` ${t.status(kind, `${d.act}: ${oneLine(decision)}`)}  ${oneLine(d.itemId)}${policy === "" ? "" : `  ${oneLine(policy)}`}  exit ${d.result.code}`,
        width,
      ),
      ...said,
      ...why,
      ...errorLines(d.result, width).slice(0, 3),
    ];
  }
}
