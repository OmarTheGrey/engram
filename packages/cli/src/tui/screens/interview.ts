// The twin interview (card TW9): `engram twin interview`, one question at a
// time in the terminal interface. Opened from the profile screen's Interview
// button and the palette; enter reads the interview as the actor (`engram
// twin interview --list`, POST /twin/interview, asked about first as a read
// with a store folder is), then asks the first question with no answer. The person types the answer: enter saves it, which runs
// `engram twin interview --question <id> --answer <text>` (shown in the
// command line row, asked about once a session) and writes it as their own
// fact through the plane; for a list question enter adds a line and enter on
// an empty line saves the lines. Skip and Back move between questions, and
// the profile the answers build grows below, by facet, with the finish line.
// Every word about what is answered, and the finish line, is the plane's
// (the state's), grouped by @engram/view.
import type { InterviewState } from "@engram/sdk";
import {
  answeredLine,
  answerHow,
  currentLine,
  interviewByFacet,
  interviewProgress,
  shareLine,
  topicOf,
} from "@engram/view";
import { parse } from "../../commands.ts";
import { type CommandSpec, command, parseOptions, type Values } from "../../registry.ts";
import { seenIn } from "../../twin.ts";
import { TextField } from "../fields.ts";
import { Form } from "../forms.ts";
import { cut, para } from "../layout.ts";
import type { RunResult } from "../runner.ts";
import type { CommandRow, Ctx } from "../screen.ts";
import { answerOf, decisionHead, errorLines, oneLine, RichScreen, type Stop } from "./rich.ts";

/** `--seen`'s value: the earlier answer an answer replaces, or none. */
const seenArg = (seen: { item_id: string; version: number } | null) =>
  seen === null ? "none" : `${seen.item_id}@${seen.version}`;

const STATE_ROUTE = /\/api\/v1\/twin\/interview$/;
const ANSWER_ROUTE = /\/api\/v1\/twin\/interview\/answer$/;

/** What POST /twin/interview/answer answers that the screen reads. */
interface Answered {
  outcome: "written" | "unchanged" | "conflict";
  message: string;
  state: InterviewState;
  replaced: { item_id: string; version: number } | null;
  dropped: { grants: number; grantees: string[] };
  item: { id: string; version: number; status: string } | null;
  event: { decision: string; reason: string; policy_id: string } | null;
  fact: { facet: string; key: string };
}

export class InterviewScreen extends RichScreen {
  readonly kind = "interview" as const;
  /** The interview as the last answer left it, else as the list read it. */
  private state: InterviewState | undefined;
  /** The question shown, by its index in the script. */
  private index = 0;
  /** A list answer's lines typed so far. */
  private typed: string[] = [];
  /** The last answer written here, and its run. */
  private saved: RunResult | undefined;
  private problem: string | undefined;
  /** Whether the command line row shows the last answer's command rather than the list's. */
  private showSaved = false;

  constructor(
    spec: CommandSpec,
    ctx: Ctx,
    values: Values = {},
    positionals: readonly string[] = [],
  ) {
    super(spec, ctx, { ...values, list: true }, positionals);
    this.extras.set("answer", new TextField(""));
  }

  override title(): string {
    return "Twin interview";
  }

  /** The command line row: the last answer's own command once one was saved, else the list's. */
  override command(ctx: Ctx): CommandRow {
    const s = this.saved;
    if (this.showSaved && s !== undefined && this.staleAs(ctx) === undefined)
      return { argv: s.argv, exit: s.code };
    return super.command(ctx);
  }

  stops(): Stop[] {
    return [
      { kind: "field", id: "answer" },
      { kind: "button", id: "save", label: "Save" },
      { kind: "button", id: "skip", label: "Skip" },
      { kind: "button", id: "back", label: "Back" },
      ...this.advancedStops(),
    ];
  }

  /** Reads the interview (--list) and shows the first question with no answer. */
  private async load(ctx: Ctx, argv?: readonly string[]): Promise<void> {
    if ((await this.run(ctx, argv)) === undefined) return;
    const listed = answerOf<{ state: InterviewState }>(this.result, STATE_ROUTE)?.state;
    if (listed === undefined) return;
    const first = this.state === undefined;
    this.state = listed;
    this.showSaved = false;
    // The question the person went on with meanwhile, and its answer, stay.
    if (!first && ctx.moved()) return;
    const open = listed.questions.findIndex((q) => q.current === null);
    this.index = open < 0 ? 0 : open;
    this.typed = [];
    this.focusOn("answer");
  }

  private question() {
    return this.state?.questions[this.index];
  }

  /** Moves to the question `step` away, keeping nothing typed. */
  private move(step: number): void {
    const n = this.state?.questions.length ?? 0;
    this.index = Math.max(0, Math.min(n - 1, this.index + step));
    this.typed = [];
    this.extras.get("answer")?.set("");
  }

  /** After a save: the next question with no answer after this one, else the next one. */
  private advance(): void {
    const qs = this.state?.questions ?? [];
    const next = qs.findIndex((q, i) => i > this.index && q.current === null);
    if (next >= 0) this.index = next;
    else this.index = Math.min(qs.length - 1, this.index + 1);
    this.typed = [];
  }

  /**
   * Writes the answer typed: the command a person would type, parsed as its
   * handler parses it, run through the router (asked about once a session).
   */
  private async save(ctx: Ctx, entries: string[]): Promise<void> {
    const q = this.question();
    if (q === undefined) return;
    const spec = command("twin interview") as CommandSpec;
    const typed = parse(
      [
        "--question",
        q.id,
        ...entries.flatMap((e) => ["--answer", e]),
        // Advanced: hold each answer as a candidate, as the form says.
        ...(this.form.get("candidate") === true ? ["--candidate"] : []),
        // The earlier answer this screen saw: another session's answer since is never overwritten unseen.
        "--seen",
        seenArg(seenIn(this.state as InterviewState, q.id, this.form.get("candidate") === true)),
      ],
      parseOptions(spec),
      false,
    );
    const form = new Form(spec, ctx.ws, typed.values as Values, []);
    const [error] = form.validate(ctx.ws, ctx.io);
    if (error !== undefined) {
      this.problem = error.message;
      return;
    }
    const [line, listed] = [this.extras.get("answer")?.value, this.typed.length];
    const result = await ctx.act(spec, form.argv(ctx.ws), form.flagValues());
    if (result === undefined) return;
    this.saved = result;
    this.showSaved = true;
    const a = answerOf<Answered>(result, ANSWER_ROUTE);
    if (a === undefined) return;
    this.state = a.state;
    // A conflict keeps the question and what was typed, on the state read now.
    if (a.outcome === "conflict") return;
    // Nor is a question gone to, or an answer typed on, while this one was saved taken away.
    const on = this.question()?.id === q.id && this.typed.length === listed;
    if (!on || this.extras.get("answer")?.value !== line) return;
    this.extras.get("answer")?.set("");
    if (a.outcome === "unchanged" || a.event?.decision === "allow") this.advance();
  }

  /** Enter: the interview read first; then a line saved, a list's line added, or with nothing typed a skip (or the list saved). */
  private async enter(ctx: Ctx): Promise<void> {
    if (this.state === undefined) {
      await this.load(ctx);
      return;
    }
    const q = this.question();
    if (q === undefined) return;
    const field = this.extras.get("answer");
    const line = (field?.value ?? "").trim();
    if (q.answer === "list") {
      if (line !== "") {
        this.typed.push(line);
        field?.set("");
        return;
      }
      if (this.typed.length > 0) {
        await this.save(ctx, this.typed);
        return;
      }
    } else if (line !== "") {
      await this.save(ctx, [line]);
      return;
    }
    ctx.say(q.current === null ? "skipped" : "kept your answer");
    this.move(1);
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    this.problem = undefined;
    switch (name) {
      case "submit": {
        const line = (this.extras.get("answer")?.value ?? "").trim();
        const entries = [...this.typed, ...(line === "" ? [] : [line])];
        if (entries.length === 0) {
          this.problem = "type an answer first, or Skip";
          return true;
        }
        await this.save(ctx, entries);
        return true;
      }
      case "rerun":
        await this.load(ctx, this.result === undefined ? undefined : this.rerunLine(ctx));
        return true;
      case "up":
      case "down":
        this.move(name === "up" ? -1 : 1);
        return true;
      case "toggle":
      case "accept":
        if (stop?.id === "advanced") {
          this.advancedOpen = !this.advancedOpen;
          return true;
        }
        if (stop?.id === "skip") {
          this.move(1);
          return true;
        }
        if (stop?.id === "back") {
          this.move(-1);
          return true;
        }
        if (stop?.id === "save") {
          await this.onKey("submit", ctx, stop);
          return true;
        }
        if (name === "accept" && (stop?.id === "answer" || this.state === undefined)) {
          await this.enter(ctx);
          return true;
        }
        return false;
    }
    return false;
  }

  protected ownHints(): string {
    return "enter save (a list: enter adds a line, enter on an empty line saves)  up down question  ctrl+s save  r read again";
  }

  /** The profile the interview built, by facet, and the finish line. */
  private grown(ctx: Ctx, state: InterviewState, width: number): string[] {
    const t = ctx.theme;
    const out = ["", cut(` ${t.bold("Your twin so far, from your answers")}`, width)];
    const facets = interviewByFacet(state);
    if (facets.length === 0)
      out.push(cut("   nothing yet: each answer you save lands here", width));
    for (const f of facets)
      for (const r of f.rows)
        out.push(
          cut(
            `   ${f.facet.padEnd(12)}${r.key}: ${oneLine(r.value)}${r.standing === "confirmed" ? "" : `  (${r.standing})`}`,
            width,
          ),
        );
    out.push("", ...para(t.status("ok", state.finish), width, " "));
    const share = shareLine(state);
    if (share !== "") out.push(...para(share, width, " "));
    return out;
  }

  protected body(ctx: Ctx, width: number, height: number): string[] {
    const t = ctx.theme;
    const out: string[] = [...this.errorHead(ctx, width)];
    const r = this.result;
    if (r === undefined)
      return [
        ...out,
        "",
        ...para(
          "Enter starts your interview: thirteen short questions about your work, one at a time. Each answer you type is written as your own fact, active and confirmed, shared with no one until you grant it. A question your profile already answers is skipped; up goes back to it.",
          width,
          " ",
        ),
      ];
    const state = this.state;
    if (state === undefined)
      return [...out, "", decisionHead(t, this.command_, r), "", ...errorLines(r, width)];
    out.push(cut(` Twin interview of ${state.person}: ${interviewProgress(state)}`, width));
    const q = this.question();
    if (q !== undefined) {
      out.push(
        "",
        cut(` ${t.bold(`[${this.index + 1}/${state.total}] ${topicOf(state, q)}`)}`, width),
        ...para(q.question, width, " "),
        ...para(`${q.hint} (${answerHow(q)})`, width, "   "),
        ...(q.current === null && q.guesses.length === 0
          ? []
          : para(`now ${currentLine(q)}`, width, "   ")),
        ...this.typed.map((l, i) => cut(`   ${i + 1}. ${oneLine(l)}`, width)),
        this.extraRow(
          ctx,
          "answer",
          q.answer === "list" ? `Line ${this.typed.length + 1}` : "Answer",
          width,
          q.answer === "list" ? "enter adds it; an empty enter saves the list" : "enter saves it",
        ),
        cut(
          `   ${this.button(ctx, "save", "Save")}   ${this.button(ctx, "skip", "Skip")}   ${this.button(ctx, "back", "Back")}`,
          width,
        ),
        ...this.advancedLines(ctx, width),
      );
    }
    if (this.problem !== undefined) out.push("", ...para(t.status("fail", this.problem), width));
    const s = this.saved;
    if (s !== undefined) {
      const a = answerOf<Answered>(s, ANSWER_ROUTE);
      out.push("", decisionHead(t, this.command_, s));
      if (a === undefined) out.push(...errorLines(s, width));
      else out.push(...para(answeredLine(a), width, "   "));
    }
    const grown = this.grown(ctx, state, width);
    const room = Math.max(3, height - out.length - 1);
    out.push(...grown.slice(0, room));
    return out;
  }
}
