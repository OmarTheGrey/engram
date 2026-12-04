// The agent profile's resources and prompts (card E8.18, decision 9, ADR
// 0060): one registry, so card E8.19 adds the skill resource and its prompts
// as entries, not as handlers. A resource is read through the same calls a
// tool makes, as the session's content actor; the c7 profile serves none.
import type { ToolContext } from "./agent/kit.ts";
import { contextOf } from "./agent/tools.ts";

/** A resource at a fixed URI. */
export interface McpResource {
  uri: string;
  name: string;
  title?: string;
  description: string;
  mimeType: string;
  read(ctx: ToolContext): Promise<string>;
}

/** Resources under a URI template such as `engram://item/{id}`. */
export interface McpResourceTemplate {
  uriTemplate: string;
  name: string;
  title?: string;
  description: string;
  mimeType: string;
  /** The template's variables from `uri`, or undefined when it is not this template's. */
  match(uri: string): Record<string, string> | undefined;
  read(ctx: ToolContext, vars: Record<string, string>): Promise<string>;
}

/** A prompt a harness may offer its user (card E8.19 supplies them). */
export interface McpPrompt {
  name: string;
  title?: string;
  description: string;
  arguments?: { name: string; description?: string; required?: boolean }[];
  messages(
    args: Record<string, string>,
  ): Promise<{ role: "user" | "assistant"; content: { type: "text"; text: string } }[]>;
}

/** What a session serves beside its tools. */
export interface Registry {
  resources: McpResource[];
  templates: McpResourceTemplate[];
  prompts: McpPrompt[];
}

const ITEM = /^engram:\/\/item\/([^/?#]+)$/;

/** The agent profile's own resources; `memoryGet` renders one item as memory_get does. */
export function builtinRegistry(
  memoryGet: (ctx: ToolContext, itemId: string) => Promise<{ text: string; isError?: boolean }>,
  policyText: (ctx: ToolContext) => Promise<string>,
): Registry {
  return {
    resources: [
      {
        uri: "engram://context",
        name: "context",
        title: "Engram context",
        description:
          "memory_context's answer: who this session acts as, its scopes, the policy, pending approvals, tools and limits.",
        mimeType: "application/json",
        read: async (ctx) => JSON.stringify(await contextOf(ctx), null, 2),
      },
      {
        uri: "engram://policy",
        name: "policy",
        title: "Engram policy",
        description: "The policy the workspace decides with, as memory_policy gives it.",
        mimeType: "application/json",
        read: policyText,
      },
    ],
    templates: [
      {
        uriTemplate: "engram://item/{id}",
        name: "item",
        title: "Engram item",
        description:
          "One item by id through the read filter, in the memory tag, as memory_get gives it.",
        mimeType: "text/plain",
        match: (uri) => {
          const m = ITEM.exec(uri);
          return m ? { id: decodeURIComponent(m[1] as string) } : undefined;
        },
        read: async (ctx, vars) => (await memoryGet(ctx, vars.id ?? "")).text,
      },
    ],
    prompts: [],
  };
}

/** `base` with `extra` added; a URI, template or prompt name given twice is refused. */
export function mergeRegistry(base: Registry, extra: Partial<Registry> | undefined): Registry {
  const merged: Registry = {
    resources: [...base.resources, ...(extra?.resources ?? [])],
    templates: [...base.templates, ...(extra?.templates ?? [])],
    prompts: [...base.prompts, ...(extra?.prompts ?? [])],
  };
  const twice = (keys: string[]) => keys.find((k, i) => keys.indexOf(k) !== i);
  const dup =
    twice(merged.resources.map((r) => r.uri)) ??
    twice(merged.templates.map((t) => t.uriTemplate)) ??
    twice(merged.prompts.map((p) => p.name));
  if (dup !== undefined) throw new Error(`MCP registry: ${dup} is registered twice`);
  return merged;
}
