// What is not recorded (card TW40, ADR 0052's amendment of 2026-12-05):
// `engram consent list`, the opt-outs of the acting person's scope as core
// gives them: the ones the person declared, each with its id, its fields
// and whether its window holds now, and the policy's own, which no command
// changes. `d` declares one from the fields (a topic, or Incognito for a
// length of time or until a time; `engram consent declare --topic | --for |
// --until`) and `x` withdraws the selected declared one (`engram consent
// withdraw <id>`), each the plain command shown and asked about before it
// runs; `e` marks an agent's declaration seen (`engram consent seen <id>`);
// the list is read again after each. Card TW40's review: each row says whose
// act it was, an agent's unseen declaration of every write is a notice at
// the top (F6), and the screen states how topics match (F7). Nothing here decides: the
// plane refuses an agent's withdrawal and anyone's declaration for another
// person's scope, and this screen shows what it answered.
import type { ConsentListResponse } from "@engram/sdk";
import { consentNotice, consentWhose, TOPIC_MATCH_NOTE } from "@engram/view";
import { parse } from "../../commands.ts";
import { optOutWords, plural } from "../../format.ts";
import { type CommandSpec, command, parseOptions, type Values } from "../../registry.ts";
import { TextField } from "../fields.ts";
import { Form } from "../forms.ts";
import { cut, para } from "../layout.ts";
import type { RunResult } from "../runner.ts";
import type { Ctx } from "../screen.ts";
import {
  answerOf,
  decisionHead,
  errorLines,
  outputLines,
  RichScreen,
  type Stop,
  viewerOf,
  windowOf,
} from "./rich.ts";

const LIST_ROUTE = /\/api\/v1\/consent$/;

type Declared = ConsentListResponse["declared"][number];

export class ConsentScreen extends RichScreen {
  readonly kind = "consent" as const;
  private selected = 0;
  private start = 0;
  /** The last declaration or withdrawal made here, and its registry entry. */
  private decided: { spec: CommandSpec; result: RunResult } | undefined;
  private problem: string | undefined;

  constructor(
    spec: CommandSpec,
    ctx: Ctx,
    values: Values = {},
    positionals: readonly string[] = [],
  ) {
    super(spec, ctx, values, positionals);
    this.extras.set("topic", new TextField(""));
    this.extras.set("for", new TextField(""));
    this.extras.set("until", new TextField(""));
  }

  override title(): string {
    return "What is not recorded";
  }

  stops(): Stop[] {
    return [
      ...(this.declared().length === 0 ? [] : [{ kind: "list", id: "declared" } as Stop]),
      { kind: "field", id: "topic" },
      { kind: "field", id: "for" },
      { kind: "field", id: "until" },
      { kind: "button", id: "declare", label: "Declare" },
      { kind: "button", id: "withdraw", label: "Withdraw" },
      ...this.advancedStops(),
    ];
  }

  async opened(ctx: Ctx): Promise<void> {
    await this.load(ctx);
  }

  private async load(ctx: Ctx, argv?: readonly string[]): Promise<void> {
    if ((await this.run(ctx, argv)) === undefined) return;
    if (this.declared().length > 0) this.focusOn("declared");
    else this.focusOn("topic");
  }

  /** The list core answered, when it did. */
  private answer(): ConsentListResponse | undefined {
    return answerOf<ConsentListResponse>(this.result, LIST_ROUTE);
  }

  /** The declared opt-outs of the last list, as core gave them. */
  declared(): Declared[] {
    return this.answer()?.declared ?? [];
  }

  private chosen(): Declared | undefined {
    const all = this.declared();
    this.selected = Math.max(0, Math.min(this.selected, all.length - 1));
    return all[this.selected];
  }

  /** The typed value of a field, trimmed. */
  private typed(id: string): string {
    return (this.extras.get(id)?.value ?? "").trim();
  }

  /**
   * Declares an opt-out from the fields, or withdraws the selected one: the
   * command a person would type, through the router's confirmation; then
   * the list again.
   */
  private async decide(ctx: Ctx, which: "declare" | "withdraw" | "seen"): Promise<void> {
    let args: string[];
    if (which === "withdraw" || which === "seen") {
      const o = this.chosen();
      if (o === undefined) {
        this.problem = `no declared opt-out is selected: there is none to ${which === "seen" ? "mark seen" : "withdraw"}`;
        return;
      }
      args = [o.id];
    } else {
      const [topic, length, until] = [this.typed("topic"), this.typed("for"), this.typed("until")];
      args = [
        ...(topic === "" ? [] : ["--topic", topic]),
        ...(length === "" ? [] : ["--for", length]),
        ...(until === "" ? [] : ["--until", until]),
      ];
      if (args.length === 0) {
        this.problem =
          "type what not to record: a topic, a length of Incognito (30m, 2h, 1d) or a time until which nothing is recorded";
        this.focusOn("topic");
        return;
      }
    }
    const spec = command(`consent ${which}`) as CommandSpec;
    const typed = parse(args, parseOptions(spec), spec.allowPositionals);
    const form = new Form(spec, ctx.ws, typed.values as Values, typed.positionals);
    const [error] = form.validate(ctx.ws, ctx.io);
    if (error !== undefined) {
      this.problem = error.message;
      return;
    }
    const result = await ctx.act(spec, form.argv(ctx.ws), form.flagValues());
    if (result === undefined) return;
    this.decided = { spec, result };
    if (which === "declare")
      for (const id of ["topic", "for", "until"]) this.extras.get(id)?.set("");
    await this.load(ctx, this.rerunLine(ctx));
  }

  protected override forgetAnswer(): void {
    super.forgetAnswer();
    this.decided = undefined;
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    this.problem = undefined;
    switch (name) {
      case "declare":
      case "withdraw":
      case "seen":
        await this.decide(ctx, name);
        return true;
      case "submit":
      case "rerun":
        await this.load(ctx, this.result === undefined ? undefined : this.rerunLine(ctx));
        return true;
      case "up":
      case "down":
        if (stop?.kind === "list")
          this.selected = Math.max(0, this.selected + (name === "up" ? -1 : 1));
        else this.focus = Math.max(0, this.focus + (name === "up" ? -1 : 1));
        return true;
      case "first":
        this.selected = 0;
        return true;
      case "last":
        this.selected = Number.MAX_SAFE_INTEGER;
        return true;
      case "toggle":
      case "accept":
        if (stop?.id === "advanced") {
          this.advancedOpen = !this.advancedOpen;
          return true;
        }
        if (stop?.id === "declare" || stop?.id === "withdraw") {
          await this.decide(ctx, stop.id);
          return true;
        }
        if (name === "accept") this.focus += 1;
        return name === "accept";
    }
    return false;
  }

  protected ownHints(): string {
    return "d declare  x withdraw  e seen  r list again  J json  tab next";
  }

  /** One declared opt-out's row: the selection mark, whether it holds now, its words and id. */
  private row(ctx: Ctx, o: Declared, mark: boolean, width: number): string {
    const t = ctx.theme;
    const state = o.active ? `${t.symbol("deny")} in force  ` : `${t.symbol("warn")} not now   `;
    const whose = `${consentWhose(o)}${o.notice ? ", not yet seen" : ""}`;
    return cut(` ${mark ? ">" : " "} ${state}${optOutWords(o)}   by ${whose}   ${o.id}`, width);
  }

  protected body(ctx: Ctx, width: number, height: number): string[] {
    const t = ctx.theme;
    const out: string[] = [...this.errorHead(ctx, width)];
    const r = this.result;
    if (r === undefined) return [...out, "", " Reading what is not recorded in your scope..."];
    const a = this.answer();
    if (a === undefined)
      return [...out, "", decisionHead(t, this.command_, r), "", ...errorLines(r, width)];
    if (!a.answered) return [...out, "", ...para(a.reason, width)];
    const all = a.declared;
    const notice = consentNotice(a);
    if (notice !== null) out.push(...para(t.status("warn", notice), width), "");
    out.push(
      cut(
        ` ${a.scope} as ${viewerOf(ctx)?.id ?? "the actor"}: ${plural(all.length, "declared opt-out")}, ${plural(a.policy_opt_outs.length, "opt-out")} of policy ${a.policy}`,
        width,
      ),
    );
    if (all.length === 0 && a.policy_opt_outs.length === 0)
      out.push(
        "",
        ...para(
          "Nothing is held back: every write the policy allows is recorded. Declare a topic not to record, or Incognito for a while, below.",
          width,
        ),
      );
    if (all.length > 0) {
      out.push("", " Declared by you");
      const onList = this.current()?.id === "declared";
      const tail = 12 + a.policy_opt_outs.length + (this.decided === undefined ? 0 : 4);
      const room = Math.max(1, Math.min(all.length, height - out.length - tail));
      this.start = windowOf(this.selected, all.length, room, this.start);
      this.chosen();
      all.slice(this.start, this.start + room).forEach((o, i) => {
        const at = this.start + i === this.selected;
        const line = this.row(ctx, o, at, width);
        out.push(at && onList ? t.reverse(line) : line);
      });
      const c = this.chosen();
      if (c !== undefined)
        out.push(cut(`   declared by ${c.declared_by} at ${c.declared_at}`, width));
    }
    if (a.policy_opt_outs.length > 0) {
      out.push("", " In the policy (changed only in its file)");
      for (const p of a.policy_opt_outs)
        out.push(
          cut(
            `   ${p.active ? "in force  " : "not now   "}${optOutWords(p.opt_out)}   consent.opt_outs[${p.index}]`,
            width,
          ),
        );
    }
    out.push(
      "",
      this.extraRow(
        ctx,
        "topic",
        "Topic",
        width,
        "whole words not to record: salary, bank account",
      ),
      this.extraRow(
        ctx,
        "for",
        "Incognito for",
        width,
        "nothing recorded from now for 30m, 2h, 1d",
      ),
      this.extraRow(ctx, "until", "Or until", width, "nothing recorded until this UTC time"),
      cut(
        `   ${this.button(ctx, "declare", "Declare")}   ${this.button(ctx, "withdraw", "Withdraw")}   d declares from the fields, x withdraws the selected one, e marks it seen`,
        width,
      ),
      cut(`   ${TOPIC_MATCH_NOTE}`, width),
      ...this.advancedLines(ctx, width),
    );
    if (this.problem !== undefined) out.push("", ...para(t.status("fail", this.problem), width));
    const d = this.decided;
    if (d !== undefined)
      out.push(
        "",
        decisionHead(t, d.spec, d.result),
        ...outputLines(d.result, width).slice(0, 3),
        ...errorLines(d.result, width),
      );
    return out;
  }
}
