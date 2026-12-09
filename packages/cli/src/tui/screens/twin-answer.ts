// Answer an ask as your twin (card TW17, its review's first improvement):
// `engram twin answer [<read-id> [<question>]] [--reply --model]`, its own
// screen with a picker. Asks waiting runs the command with no read id, which
// lists the asks of your twin no answer was given to yet (never their
// questions, which were never recorded); up and down pick one, and enter on
// the list fills its read id, so you type the colleague's question and the
// prose. An ask whose answer awaits your review (card TW18's fix pass) is
// listed apart, below, never picked: the queue's Held answers or `engram
// twin held` release, edit or decline it. Enter on a field runs the command as the form stands: with no
// reply, the ask's evidence and the answer contract; with a reply and a
// model, the answer checked, labelled and recorded, its text to give drawn
// label first. The plane decides everything; every string from the log
// passes `oneLine` (safe) before it reaches the terminal.
import type { AskAwaitingReview, TwinAnswerEvidenceResponse, UnansweredAsk } from "@engram/sdk";
import { cut, para } from "../layout.ts";
import type { Ctx } from "../screen.ts";
import { answerOf, decisionHead, errorLines, oneLine, RichScreen, type Stop } from "./rich.ts";

const EVIDENCE = /\/api\/v1\/twin\/answer\/evidence$/;

/** One waiting ask as the picker draws it: its read id, who asked, when, what it returned. */
export const askRow = (a: UnansweredAsk) =>
  `${a.read_id}  ${a.asker} at ${a.at}, ${a.outcome === "refused" ? "refused" : `${a.item_count} item${a.item_count === 1 ? "" : "s"} returned`}`;

/** One ask whose answer awaits your review, as the screen lists it apart (card TW18's fix pass). */
export const awaitingRow = (a: AskAwaitingReview) =>
  `${a.read_id}  ${a.asker} at ${a.at}; its answer is held as ${a.item_id} v${a.version}${a.expires_at === null ? "" : `, expires ${a.expires_at}`}`;

export class TwinAnswerScreen extends RichScreen {
  readonly kind = "twin-answer" as const;
  protected top = 0;
  /** The waiting ask the picker is on. */
  picked = 0;

  override title(): string {
    return "Answer an ask";
  }

  /** The asks the last listing returned, or none when the last run was no listing. */
  asks(): UnansweredAsk[] {
    const a = answerOf<TwinAnswerEvidenceResponse>(this.result, EVIDENCE);
    return a?.asks ?? [];
  }

  /** The asks whose answer awaits your review, from the last listing (card TW18's fix pass). */
  awaiting(): AskAwaitingReview[] {
    const a = answerOf<TwinAnswerEvidenceResponse>(this.result, EVIDENCE);
    return a?.awaiting_review ?? [];
  }

  stops(): Stop[] {
    const listing = this.asks().length > 0 && !this.edited;
    const awaiting = this.awaiting().length > 0 && !this.edited;
    return [
      { kind: "field", id: "pos:read-id" },
      { kind: "field", id: "pos:question" },
      { kind: "field", id: "reply" },
      { kind: "field", id: "model" },
      { kind: "button", id: "button:asks", label: "Asks waiting" },
      { kind: "button", id: "button:answer", label: "Run" },
      ...this.advancedStops(),
      ...(listing ? [{ kind: "list", id: "asks" } as Stop] : []),
      ...(this.result !== undefined && !listing && !awaiting
        ? [{ kind: "list", id: "result" } as Stop]
        : []),
    ];
  }

  /** Runs the command with no read id, question or reply: the asks waiting. */
  private async listAsks(ctx: Ctx): Promise<void> {
    this.picked = 0;
    this.top = 0;
    const argv = ["twin", "answer", ...ctx.ws.argsFor(this.command_)];
    const ran = await this.run(ctx, argv);
    const waiting = this.awaiting().length;
    const apart =
      waiting === 0 ? "" : `${waiting} await${waiting === 1 ? "s" : ""} your review, listed apart`;
    if (ran !== undefined && this.asks().length > 0) {
      this.focusOn("asks");
      if (waiting > 0) ctx.say(apart);
    } else if (this.result !== undefined)
      ctx.say(`no ask of your twin waits for an answer${waiting === 0 ? "" : `; ${apart}`}`);
  }

  /** The picked ask's read id into the form; the question and the prose are typed next. */
  private pick(ctx: Ctx): void {
    const ask = this.asks()[this.picked];
    if (ask === undefined) return;
    this.set("pos:read-id", ask.read_id);
    this.changed(ctx);
    this.focusOn("pos:question");
    ctx.say(`read id ${ask.read_id} of ${ask.asker}'s ask: type their question, then your prose`);
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    switch (name) {
      case "submit":
      case "accept":
        if (stop?.id === "button:asks") {
          await this.listAsks(ctx);
          return true;
        }
        if (stop?.id === "asks") {
          this.pick(ctx);
          return true;
        }
        if (stop?.id === "advanced") {
          this.advancedOpen = !this.advancedOpen;
          return true;
        }
        if (stop?.id === "result" && name === "accept") return true;
        this.top = 0;
        if ((await this.run(ctx)) !== undefined) this.focusOn("result");
        return true;
      case "toggle":
        if (stop?.id === "button:asks" || stop?.id === "button:answer" || stop?.id === "asks")
          return this.onKey("accept", ctx, stop);
        if (stop?.id === "advanced") this.advancedOpen = !this.advancedOpen;
        return stop?.id === "advanced";
      case "rerun":
        if (this.result !== undefined) await this.run(ctx, this.rerunLine(ctx));
        return true;
      case "up":
      case "down": {
        const step = name === "up" ? -1 : 1;
        if (stop?.id === "asks")
          this.picked = Math.max(0, Math.min(this.asks().length - 1, this.picked + step));
        else if (stop?.id === "result") this.top = Math.max(0, this.top + step);
        else this.focus = Math.max(0, this.focus + step);
        return true;
      }
    }
    return false;
  }

  protected ownHints(): string {
    return "enter run  tab a field or a button  up down pick an ask or scroll  v plain  J json";
  }

  protected body(ctx: Ctx, width: number, height: number): string[] {
    const t = ctx.theme;
    const out = [
      ...this.errorHead(ctx, width),
      this.fieldRow(ctx, "pos:read-id", width, 14, "an ask's read id; Asks waiting picks one"),
      this.fieldRow(ctx, "pos:question", width, 14, "the colleague's question; never recorded"),
      this.fieldRow(ctx, "reply", width, 14, "empty for the evidence; prose citing [<item_id>]"),
      this.fieldRow(ctx, "model", width, 14, "provider/model-id of the prose's model"),
      cut(
        ` ${this.button(ctx, "button:asks", "Asks waiting")}  the asks of your twin with no answer yet   ${this.button(ctx, "button:answer", "Run")}  the evidence, or the answer`,
        width,
      ),
      ...this.advancedLines(ctx, width),
    ];
    const r = this.result;
    if (r === undefined || this.edited) {
      if (r === undefined)
        out.push(
          "",
          ...para(
            "Your twin answers a colleague's ask in prose only here or from your own agent: the evidence first, then prose citing it, checked, labelled as your twin's and recorded. Evidence stays the default answer.",
            width,
          ),
        );
      return out;
    }
    const asks = this.asks();
    const awaiting = this.awaiting();
    if (asks.length > 0 || awaiting.length > 0) {
      if (asks.length > 0) {
        const focused = this.current()?.id === "asks";
        out.push("", cut(` ${asks.length} ask${asks.length === 1 ? "" : "s"} waiting:`, width));
        asks.forEach((a, i) => {
          const line = cut(`  ${i === this.picked ? ">" : " "} ${oneLine(askRow(a))}`, width);
          out.push(i === this.picked && focused ? t.reverse(line) : line);
        });
        out.push(
          ...para("enter fills the picked read id; then the question and the prose.", width, "   "),
        );
      } else out.push("", cut(" no ask of your twin waits for an answer.", width));
      // Card TW18's fix pass: held for your review, so never picked to answer again.
      if (awaiting.length > 0) {
        out.push(
          "",
          cut(` ${awaiting.length} awaiting your review, not to be answered again:`, width),
          ...awaiting.map((a) => cut(`    ${oneLine(awaitingRow(a))}`, width)),
          ...para(
            "release, edit or decline each in Held answers (the queue, Q), or with engram twin held.",
            width,
            "   ",
          ),
        );
      }
      return out;
    }
    if (r.code !== 0) {
      out.push("", decisionHead(t, this.command_, r), "", ...errorLines(r, width));
      if (r.out.trim() === "") return out;
    }
    const lines = oneLine(r.out) === "" ? [] : r.out.replace(/\n$/, "").split("\n").map(oneLine);
    const wrapped = lines.flatMap((l) => (l === "" ? [""] : para(l, width, " ")));
    const room = Math.max(1, height - out.length - 1);
    this.top = Math.min(this.top, Math.max(0, wrapped.length - room));
    out.push("", ...wrapped.slice(this.top, this.top + room));
    return out;
  }
}
