// The OpenAPI 3.1 document, built from the route table (card E8.1, ADR 0027
// decision 1) with Zod 4's own JSON Schema export, no OpenAPI plugin. Every
// schema a route names is a component under the name ./contract.ts gives it;
// core's contracts keep the names of sdk/schema/*.json. `make api` writes the
// result to sdk/openapi.json, and the TypeScript client is generated from it.
import { crossFieldRules, SCHEMA_VERSION } from "@engram/core";
import { z } from "zod";
import { COMPONENTS } from "./contract.ts";
import { DISCLOSURE } from "./disclosure.ts";
import { API_PREFIX, ROUTES, type Route, UNVERIFIED } from "./routes.ts";

const REF = (name: string) => ({ $ref: `#/components/schemas/${name}` });

/** The component name of a schema the table uses; every one must have one. */
function nameOf(schema: z.ZodType, route: Route): string {
  for (const [name, s] of Object.entries(COMPONENTS)) if (s === schema) return name;
  throw new Error(`route ${route.id}: a schema without a component name in contract.ts`);
}

/** Drops the keys a component does not carry in OpenAPI (`$schema`, `$id`), at any depth. */
function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => k !== "$schema" && k !== "$id")
        .map(([k, v]) => [k, clean(v)]),
    );
  return value;
}

/**
 * Card GV31's fix pass: the answer a route gives under the option
 * responses.noninterference, as a schema of its own. Each component a
 * changing route's answer reaches is copied as NI_<name>, every field the
 * declared list removes (by its last name: seq, set_seq, the audit head)
 * dropped from its `required`, a nulled field made nullable, and an event
 * the EventView component (a MemoryEvent with no seq). The route names the
 * copy under `x-engram-noninterference`; the generated clients keep the
 * route's own schema, which is its answer without the option.
 */
function noninterferenceSchemas(schemas: Record<string, unknown>): {
  components: Record<string, unknown>;
  changing: Set<string>;
  changed: Set<string>;
} {
  const changing = new Set(
    Object.entries(DISCLOSURE)
      .filter(([, fields]) =>
        fields.some((f) => ["removed", "redacted", "nulled"].includes(f.under)),
      )
      .map(([route]) => route),
  );
  const optional = new Set(
    Object.values(DISCLOSURE)
      .flat()
      .filter((f) => f.under === "removed")
      .map((f) => f.field.split(".").at(-1)?.replace("[]", "") ?? ""),
  );
  const nullable = new Set(
    Object.values(DISCLOSURE)
      .flat()
      .filter((f) => f.under === "nulled")
      .map((f) => f.field.split(".").at(-1)?.replace("[]", "") ?? ""),
  );
  const refName = (ref: string) => ref.replace("#/components/schemas/", "");
  const reach = new Set<string>();
  const visit = (v: unknown) => {
    if (Array.isArray(v)) for (const x of v) visit(x);
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        if (k === "$ref" && typeof x === "string") {
          const name = refName(x);
          if (!reach.has(name)) {
            reach.add(name);
            visit(schemas[name]);
          }
        } else visit(x);
      }
  };
  for (const r of ROUTES)
    if (changing.has(r.id)) {
      const name = nameOf(r.response, r);
      reach.add(name);
      visit(schemas[name]);
    }
  // Only a component that holds a changed field, or reaches one, is copied;
  // every other reference stays the route's own (a recursive JsonValue too).
  const holds = (v: unknown): boolean =>
    Array.isArray(v)
      ? v.some(holds)
      : !!v &&
        typeof v === "object" &&
        Object.entries(v).some(
          ([k, x]) =>
            (k === "properties" &&
              x !== null &&
              typeof x === "object" &&
              Object.keys(x).some((n) => optional.has(n) || nullable.has(n))) ||
            holds(x),
        );
  const changed = new Set([...reach].filter((name) => holds(schemas[name])));
  const refsOf = (v: unknown, out = new Set<string>()): Set<string> => {
    if (Array.isArray(v)) for (const x of v) refsOf(x, out);
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v))
        if (k === "$ref" && typeof x === "string") out.add(refName(x));
        else refsOf(x, out);
    return out;
  };
  for (let grew = true; grew; ) {
    grew = false;
    for (const name of reach)
      if (!changed.has(name) && [...refsOf(schemas[name])].some((r) => changed.has(r))) {
        changed.add(name);
        grew = true;
      }
  }
  const rename = (name: string) =>
    name === "MemoryEvent" ? "EventView" : changed.has(name) ? `NI_${name}` : name;
  const relax = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(relax);
    if (!v || typeof v !== "object") return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === "$ref" && typeof x === "string") out[k] = REF(rename(refName(x))).$ref;
      else if (k === "required" && Array.isArray(x))
        out[k] = x.filter((name) => !optional.has(String(name)));
      else if (k === "properties" && x && typeof x === "object")
        out[k] = Object.fromEntries(
          Object.entries(x).map(([name, s]) => [
            name,
            nullable.has(name) ? { anyOf: [relax(s), { type: "null" }] } : relax(s),
          ]),
        );
      else out[k] = relax(x);
    }
    return out;
  };
  const components: Record<string, unknown> = {};
  for (const name of [...changed].sort())
    if (name !== "MemoryEvent") components[`NI_${name}`] = relax(schemas[name]);
  return { components, changing, changed };
}

const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: REF("ErrorResponse") } },
});

/** What each error status means, for the document. */
const ERRORS: Record<number, string> = {
  400: "the request fails its schema, or the plane refused the call (InvalidCallError)",
  401: "on a server with credentials (ADR 0042): no bearer credential, or one it does not accept; WWW-Authenticate names the protected-resource metadata",
  403: "the Host or Origin is not this server's, or the credential's actor is not the request's (forbidden_actor)",
  404: "no such route, or the read id names no read event the actor made (another actor's read answers as an unknown id)",
  413: "the body is over the size limit",
  415: "the body is not application/json",
  429: "on a server that takes API keys (card GV22): too many wrong keys for this key id or from this client, or too many keys being checked; refused before the key is looked at, the same for a known id and an unknown one, with a Retry-After header in seconds",
  500: "an unexpected error; the body carries no internals",
  501: "the Plane method's card has not landed; the body names it",
  503: "the workspace has no store (no_store), or the log cannot answer (card GV21): its database connection was lost (log_unavailable; the next call connects again), or another server took its writer lease (lease_lost; this server writes it no more, so asking it again does not help); the message says what is known of the step in progress, and `recorded` names the events the call had recorded before it, which stand, so the log is read before the call is made again",
};

/** What 503 means on GET /health, which asks the log nothing (card GV21). */
const HEALTH_ENDED =
  "this server will not answer for its log again until it is started again (card GV21): another server took the log's writer lease (lease_lost), or its connection closed for good (log_unavailable); a database that is away for now is not told here, since the next call connects again";

/**
 * What a status means on one route: the shared text, and for a route that
 * lists 403 among its own errors (POST /procedures/admit, card E9.6, and
 * POST /twin/ask, card TW13) the refusal of a self-asserted actor beside it,
 * in the words of its UNVERIFIED entry.
 */
function describeError(r: (typeof ROUTES)[number], status: number): string {
  if (r.id === "health" && status === 503) return HEALTH_ENDED;
  const shared = ERRORS[status] ?? "";
  return status === 403 && r.errors.includes(403) && r.unverified !== undefined
    ? `${shared}; or, on this route, ${UNVERIFIED[r.unverified].document}`
    : shared;
}

export function openApiDocument(): Record<string, unknown> {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(COMPONENTS)) registry.add(schema, { id });
  // The cross-field rules zod states as refinements, written as JSON Schema
  // (card GV9), so the served schemas refuse what zod refuses.
  const { schemas } = z.toJSONSchema(registry, {
    uri: (id) => `#/components/schemas/${id}`,
    override: crossFieldRules,
  });
  const cleaned = clean(schemas) as Record<string, unknown>;
  const ni = noninterferenceSchemas(cleaned);

  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of ROUTES) {
    const path = `${API_PREFIX}${r.path}`;
    const params = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => ({
      name: m[1],
      in: "path",
      required: true,
      schema: { type: "string" },
    }));
    const open = r.id === "health";
    const statuses = [
      ...new Set([
        ...r.errors,
        ...(open ? [] : [401, 429]),
        403,
        404,
        500,
        // Card GV21: every route that reaches the log.
        ...(open ? [] : [503]),
        ...(r.request ? [413, 415] : []),
      ]),
    ];
    const operation: Record<string, unknown> = {
      operationId: r.id,
      summary: r.summary,
      // A server with credentials needs a bearer one; in process and under the waiver, none.
      ...(open ? {} : { security: [{}, { bearer: [] }] }),
      ...(params.length > 0 ? { parameters: params } : {}),
      ...(r.request
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: REF(nameOf(r.request, r)) } },
            },
          }
        : {}),
      responses: {
        "200": {
          description: "the result; a policy decision of any kind is 200 with its event",
          content: { "application/json": { schema: REF(nameOf(r.response, r)) } },
          ...(ni.changing.has(r.id)
            ? {
                "x-engram-noninterference": {
                  description:
                    "the answer of a server under responses.noninterference (engram serve --noninterference): the declared fields of this route removed, redacted or answered null (engram doctor --disclosure)",
                  schema: REF(
                    ni.changed.has(nameOf(r.response, r))
                      ? `NI_${nameOf(r.response, r)}`
                      : nameOf(r.response, r),
                  ),
                },
              }
            : {}),
        },
        ...Object.fromEntries(
          statuses
            .sort((a, b) => a - b)
            .map((s) => [
              String(s),
              {
                ...errorResponse(describeError(r, s)),
                ...(s === 429
                  ? {
                      headers: {
                        "Retry-After": {
                          description: "Whole seconds to wait before asking again.",
                          schema: { type: "integer", minimum: 1 },
                        },
                      },
                    }
                  : {}),
              },
            ]),
        ),
      },
    };
    paths[path] = { ...paths[path], [r.method]: operation };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Engram",
      version: `0.0.0+schema.${SCHEMA_VERSION}`,
      description:
        "The Engram control plane over HTTP (ADR 0027): every route calls the Plane. A server started with credentials (ADR 0042) takes a bearer API key or a JWT of its issuer and binds the request's actor to it; one started with --insecure-loopback answers on loopback with self-asserted actors.",
    },
    servers: [{ url: "http://127.0.0.1:7313" }],
    paths,
    components: {
      schemas: { ...cleaned, ...ni.components },
      securitySchemes: {
        bearer: {
          type: "http",
          scheme: "bearer",
          description:
            "An Engram API key (egk_...) or a JWT access token of the server's issuer (ADR 0042)",
        },
      },
    },
  };
}
