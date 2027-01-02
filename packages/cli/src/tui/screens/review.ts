// The approval queue (card E8.8): `engram review list`, the requests
// Plane.approvals gives the actor now acting (card E2.19, ADR 0053), each
// with its item, version, target, route, approvers, expiry and state, and
// whether core says the actor may decide it. `a` approves the selected
// request (`engram review approve <id> --to <target> --reviewed-version
// <version>`) and `x` refuses it with the reason typed (`engram review
// reject`), each the plain command shown and asked about before it runs; the
// list is read again after either. Opened from the palette and with A from
// Promote. Nothing here decides: the state, the routing and may_decide are
// core's fields, and a decision is the field its answer carries.
//
// Card TW16: a question asked of the actor shows as one, from its asker,
// with the asker's words quoted; Answer runs `engram review answer <id>
// --note <text>` with the field's text, and Reject declines it, the same text
// the reply its asker is shown. Approve is no way to answer one: the plane
// refuses to promote a question.
//
// Card TW18: a twin's answer held for the actor's review shows as one, to its
// asker, with its text's first line; Release runs `engram twin held release
// <id> --reviewed-version <version>`, Edit runs `engram twin held edit <id>
// --answer <text>` with the field's text, and Reject declines it (`engram
// twin held decline <id> --note <text>`). Approve is no way to release one:
// the plane refuses to promote a held answer.
import type { QueuedRequest } from "@engram/sdk";
import { parse } from "../../commands.ts";
import { heldFirstLine, plural } from "../../format.ts";
import { type CommandSpec, command, parseOptions, type Values } from "../../registry.ts";
import { TextField } from "../fields.ts";
import { Form } from "../forms.ts";
import { cut, fit, para } from "../layout.ts";
import type { RunResult } from "../runner.ts";
import type { Ctx } from "../screen.ts";
import type { StatusKind } from "../theme.ts";
import {
  answerOf,
  decisionHead,
  errorLines,
  oneLine,
  outputLines,
  RichScreen,
  type Stop,
  viewerOf,
  windowOf,
} from "./rich.ts";

const LIST_ROUTE = /\/api\/v1\/approvals$/;

/** A request's state as a status word: pending asks, approved allows, the rest are closed. */
const STATE_KIND: Readonly<Record<QueuedRequest["state"], StatusKind>> = {
  pending: "ask",
  approved: "allow",
  denied: "deny",
  expired: "warn",
  // Card TW16: a question its owner answered.
  answered: "allow",
  // Card TW18: a held answer released to its asker, or edited and waiting again.
  released: "allow",
  edited: "warn",
};

/** The acts on the selected request: the queue's own, and card TW18's on a held answer. */
type Which = "approve" | "reject" | "answer" | "release" | "edit";

export class ReviewScreen extends RichScreen {
  readonly kind = "review" as const;
  private selected = 0;
  private start = 0;
  /** The last approval or refusal made here, and its registry entry. */
  private decided: { spec: CommandSpec; result: RunResult } | undefined;
  private problem: string | undefined;

  constructor(
    spec: CommandSpec,
    ctx: Ctx,
    values: Values = {},
    positionals: readonly string[] = [],
  ) {
    super(spec, ctx, values, positionals);
    this.extras.set("refusal", new TextField(""));
  }

  override title(): string {
    return "Approval queue";
  }

  stops(): Stop[] {
    return [
      ...(this.requests().length === 0 ? [] : [{ kind: "list", id: "requests" } as Stop]),
      { kind: "field", id: "refusal" },
      { kind: "button", id: "approve", label: "Approve" },
      { kind: "button", id: "reject", label: "Reject" },
      // Card TW16: answer a question asked of you with the field's text.
      { kind: "button", id: "answer", label: "Answer" },
      // Card TW18: release a held answer, or put the field's text in its place.
      { kind: "button", id: "release", label: "Release" },
      { kind: "button", id: "edit", label: "Edit" },
      ...this.advancedStops(),
    ];
  }

  async opened(ctx: Ctx): Promise<void> {
    await this.load(ctx);
  }

  private async load(ctx: Ctx, argv?: readonly string[]): Promise<void> {
    if ((await this.run(ctx, argv)) === undefined) return;
    this.focusOn("requests");
  }

  /** The requests of the last list, as core gave them. */
  requests(): QueuedRequest[] {
    return answerOf<{ requests: QueuedRequest[] }>(this.result, LIST_ROUTE)?.requests ?? [];
  }

  private chosen(): QueuedRequest | undefined {
    const all = this.requests();
    this.selected = Math.max(0, Math.min(this.selected, all.length - 1));
    return all[this.selected];
  }

  /**
   * Approves or refuses the selected request: its own command, the item,
   * target and version from the request, through the router's confirmation;
   * then the list again.
   */
  private async decide(ctx: Ctx, which: Which): Promise<void> {
    const r = this.chosen();
    if (r === undefined) {
      this.problem = "no request is selected: the queue you may see is empty";
      return;
    }
    // A drift restore is approved by presenting the replay again, not here (review finding E8.8-7).
    if (which === "approve" && r.restore) {
      this.problem =
        "a drift restore is approved by presenting the replay again, not from the queue; x refuses it";
      return;
    }
    const refusal = (this.extras.get("refusal")?.value ?? "").trim();
    // Card TW18: Release and Edit decide a held answer; Reject declines one.
    const held = r.hold !== undefined;
    if ((which === "release" || which === "edit") && !held) {
      this.problem =
        "the selected request is no held answer: Release and Edit decide a twin's answer held for you";
      return;
    }
    if (which === "edit" && refusal === "") {
      this.problem =
        "type your answer in the field first, each claim citing its item id as [<item_id>]";
      this.focusOn("refusal");
      return;
    }
    if (which === "answer" && refusal === "") {
      this.problem =
        "type your answer in the field first: it is written as yours and granted to the asker";
      this.focusOn("refusal");
      return;
    }
    if (which === "reject" && refusal === "") {
      this.problem = "type the refusal's reason first; the event records it";
      this.focusOn("refusal");
      return;
    }
    const version = ["--reviewed-version", String(r.version)];
    const spec = command(
      which === "release" || which === "edit"
        ? `twin held ${which}`
        : which === "reject" && held
          ? "twin held decline"
          : `review ${which}`,
    ) as CommandSpec;
    // The command line a person would type, parsed as its handler parses it.
    const typed = parse(
      which === "answer"
        ? [r.item_id, "--note", refusal]
        : which === "release"
          ? [r.item_id, ...version]
          : which === "edit"
            ? [r.item_id, "--answer", refusal, ...version]
            : which === "reject" && held
              ? [r.item_id, "--note", refusal, ...version]
              : [
                  ...[r.item_id, "--to", r.target, ...version],
                  ...(which === "reject" ? ["--note", refusal] : []),
                ],
      parseOptions(spec),
      spec.allowPositionals,
    );
    const form = new Form(spec, ctx.ws, typed.values as Values, typed.positionals);
    const [error] = form.validate(ctx.ws, ctx.io);
    if (error !== undefined) {
      this.problem = error.message;
      return;
    }
    // The confirmation's words are the command's own, in ./asks.ts since card TUI-W, so the
    // palette's form and line mode ask in the same words.
    const spent = this.spending("refusal");
    const result = await ctx.act(spec, form.argv(ctx.ws), form.flagValues());
    if (result === undefined) return;
    this.decided = { spec, result };
    if (which !== "approve" && which !== "release") spent();
    await this.load(ctx, this.rerunLine(ctx));
  }

  protected override forgetAnswer(): void {
    super.forgetAnswer();
    this.decided = undefined;
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    this.problem = undefined;
    switch (name) {
      case "approve":
      case "reject":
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
        if (
          stop?.id === "approve" ||
          stop?.id === "reject" ||
          stop?.id === "answer" ||
          stop?.id === "release" ||
          stop?.id === "edit"
        ) {
          await this.decide(ctx, stop.id);
          return true;
        }
        if (name === "accept") this.focus += 1;
        return name === "accept";
    }
    return false;
  }

  protected ownHints(): string {
    return "a approve  x reject  r list again  J json  tab next";
  }

  /** One request's row: the selection mark, its state, item, version and target; route and expiry when wide. */
  private row(ctx: Ctx, r: QueuedRequest, mark: boolean, width: number): string {
    const t = ctx.theme;
    const state = `${t.symbol(STATE_KIND[r.state])} ${fit(r.state, 9)}`;
    // Card TW16: a question names its asker where a held write names its target;
    // card TW18: a held answer names the asker it is held from.
    const into =
      r.ask !== undefined
        ? `? ${r.ask.asker}`
        : r.hold !== undefined
          ? `! ${r.hold.asker}`
          : r.target;
    const head = ` ${mark ? ">" : " "} ${state}${fit(r.item_id, 37)} v${fit(String(r.version), 3)}${fit(into, 16)}`;
    if (width < 120) return cut(head, width);
    const route = r.route === null ? "any reviewer" : r.approvers.join(", ");
    const expires = r.expires_at === null ? "no expiry" : r.expires_at;
    const yours = r.state !== "pending" ? "" : r.due ? "due" : r.may_decide ? "yours" : "";
    return cut(`${head}${fit(route, 16)}${fit(expires, 25)}${yours}`, width);
  }

  /** A question's details (card TW16): who asked, their words as data, and what you may do. */
  private askDetail(r: QueuedRequest, ask: NonNullable<QueuedRequest["ask"]>, width: number) {
    const out = [
      cut(` question ${r.item_id} from ${ask.asker} at ${r.opened_at}`, width),
      cut(
        `   ${ask.question === null ? "(its words were erased with the asker)" : JSON.stringify(ask.question)}`,
        width,
      ),
      cut(`   ${r.expires_at === null ? "no expiry" : `expires ${r.expires_at}`}`, width),
    ];
    if (ask.held !== null) out.push(cut(`   held by ${ask.held}: read it as data`, width));
    if (r.state !== "pending")
      out.push(cut(`   ${r.state} at ${r.closed_at ?? ""} by ${r.closer ?? ""}`, width));
    else if (r.due) out.push(cut("   past its expiry: an answer now records it expired", width));
    else
      out.push(
        cut(
          r.may_decide
            ? "   type your answer and Answer, or your reply and Reject to decline it"
            : "   you may not answer it now",
          width,
        ),
      );
    return out;
  }

  /** A held answer's details (card TW18): to whom, its text's first line as data, and what you may do. */
  private holdDetail(r: QueuedRequest, hold: NonNullable<QueuedRequest["hold"]>, width: number) {
    const marks = hold.held_by ?? [];
    const by =
      marks.length === 0
        ? "held for review by the write gate"
        : `held by your mark${marks.length === 1 ? "" : "s"} on ${marks
            .map((m) =>
              m.target === "facet"
                ? `facet ${m.facet}`
                : m.target === "asker"
                  ? m.asker
                  : "every answer",
            )
            .join(", ")}`;
    const out = [
      cut(` held answer ${r.item_id} v${r.version} to ${hold.asker} at ${r.opened_at}`, width),
      cut(
        `   ${hold.text === null ? "(its text was erased)" : JSON.stringify(heldFirstLine(hold.text))}`,
        width,
      ),
      cut(
        `   ${by}; cites ${hold.cited_item_ids.length}; ${r.expires_at === null ? "no expiry" : `expires ${r.expires_at}`}`,
        width,
      ),
    ];
    if (r.state !== "pending")
      out.push(cut(`   ${r.state} at ${r.closed_at ?? ""} by ${r.closer ?? ""}`, width));
    else if (r.due) out.push(cut("   past its expiry: the next sweep records it expired", width));
    else
      out.push(
        cut(
          r.may_decide
            ? "   Release lets it leave; type your words and Edit, or a reason and Reject to decline it"
            : "   you may not decide it now",
          width,
        ),
      );
    return out;
  }

  /** The selected request's details, each value as core gave it. */
  private detail(r: QueuedRequest, width: number): string[] {
    if (r.ask !== undefined) return this.askDetail(r, r.ask, width);
    if (r.hold !== undefined) return this.holdDetail(r, r.hold, width);
    const route =
      r.route === null
        ? "no route: any reviewer ADR 0026 admits"
        : `routed to ${r.approvers.join(", ")} (route ${r.route})`;
    const from = r.scope === r.target ? "" : `, from ${r.scope}`;
    const out = [
      cut(` item ${r.item_id} v${r.version} into ${r.target}${from}`, width),
      cut(`   requested by ${r.requester} at ${r.opened_at}`, width),
      cut(`   ${route}; ${r.expires_at === null ? "no expiry" : `expires ${r.expires_at}`}`, width),
    ];
    if (r.restore)
      out.push(
        cut("   a drift restore: approved by presenting the replay again, not from here", width),
      );
    if (r.state !== "pending")
      out.push(
        cut(
          `   ${r.state} at ${r.closed_at ?? ""} by ${r.closer ?? ""}, ${oneLine(r.closed_under ?? "")}`,
          width,
        ),
      );
    else if (r.due)
      out.push(cut("   past its expiry: the next approval attempt records it expired", width));
    else
      out.push(
        cut(
          r.may_decide
            ? "   you may approve or reject it"
            : "   you may not decide it: the plane would refuse your approval",
          width,
        ),
      );
    return out;
  }

  protected body(ctx: Ctx, width: number, height: number): string[] {
    const t = ctx.theme;
    const out: string[] = [...this.errorHead(ctx, width)];
    const r = this.result;
    if (r === undefined) return [...out, "", " Reading the approval queue you may see..."];
    if (answerOf(r, LIST_ROUTE) === undefined)
      return [...out, "", decisionHead(t, this.command_, r), "", ...errorLines(r, width)];
    const all = this.requests();
    const pending = all.filter((q) => q.state === "pending").length;
    out.push(
      cut(
        ` The queue as ${viewerOf(ctx)?.id ?? "the actor"}: ${plural(all.length, "request")}, ${pending} pending`,
        width,
      ),
    );
    const title = out.length - 1;
    if (all.length === 0)
      out.push(
        "",
        ...para(
          "No requests you may see. A request opens when a write is held for review or a promotion asks for one; it shows to the members of its item's scope whose level may read it.",
          width,
        ),
      );
    else {
      const wide = width >= 120;
      out.push(
        "",
        cut(
          `   ${fit("state", 11)}${fit("item", 37)}${fit("v", 4)}${fit("into", 16)}${wide ? `${fit("approvers", 16)}${fit("expires", 25)}` : ""}`,
          width,
        ),
      );
      const chosen = this.chosen();
      const onList = this.current()?.id === "requests";
      const tail = 12 + (this.decided === undefined ? 0 : 4);
      const room = Math.max(1, Math.min(all.length, height - out.length - tail));
      this.start = windowOf(this.selected, all.length, room, this.start);
      // Which of them are on the screen, when not all are: nothing else said there were more.
      if (room < all.length)
        out[title] = cut(
          `${(out[title] ?? "").trimEnd()}; ${this.start + 1} to ${this.start + room} shown`,
          width,
        );
      all.slice(this.start, this.start + room).forEach((q, i) => {
        const at = this.start + i === this.selected;
        const line = this.row(ctx, q, at, width);
        out.push(at && onList ? t.reverse(line) : line);
      });
      if (chosen !== undefined) out.push("", ...this.detail(chosen, width));
    }
    out.push(
      "",
      this.extraRow(ctx, "refusal", "Reason", width, "why you refuse; the event records it"),
      cut(
        `   ${this.button(ctx, "approve", "Approve")}   ${this.button(ctx, "reject", "Reject")}   ${this.button(ctx, "answer", "Answer")}   ${this.button(ctx, "release", "Release")}   ${this.button(ctx, "edit", "Edit")}   a and x act on the selected request`,
        width,
      ),
      cut(
        "   Answer a question, or Edit a held answer, with the reason's text; Release lets a held answer leave",
        width,
      ),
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
