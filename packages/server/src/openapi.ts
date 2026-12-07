// The OpenAPI 3.1 document, built from the route table (card E8.1, ADR 0027
// decision 1) with Zod 4's own JSON Schema export, no OpenAPI plugin. Every
// schema a route names is a component under the name ./contract.ts gives it;
// core's contracts keep the names of sdk/schema/*.json. `make api` writes the
// result to sdk/openapi.json, and the TypeScript client is generated from it.
import { SCHEMA_VERSION } from "@engram/core";
import { z } from "zod";
import { COMPONENTS } from "./contract.ts";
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
  500: "an unexpected error; the body carries no internals",
  501: "the Plane method's card has not landed; the body names it",
  503: "the workspace has no store",
};

/**
 * What a status means on one route: the shared text, and for a route that
 * lists 403 among its own errors (POST /procedures/admit, card E9.6, and
 * POST /twin/ask, card TW13) the refusal of a self-asserted actor beside it,
 * in the words of its UNVERIFIED entry.
 */
function describeError(r: (typeof ROUTES)[number], status: number): string {
  const shared = ERRORS[status] ?? "";
  return status === 403 && r.errors.includes(403) && r.unverified !== undefined
    ? `${shared}; or, on this route, ${UNVERIFIED[r.unverified].document}`
    : shared;
}

export function openApiDocument(): Record<string, unknown> {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(COMPONENTS)) registry.add(schema, { id });
  const { schemas } = z.toJSONSchema(registry, { uri: (id) => `#/components/schemas/${id}` });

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
        ...(open ? [] : [401]),
        403,
        404,
        500,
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
        },
        ...Object.fromEntries(
          statuses
            .sort((a, b) => a - b)
            .map((s) => [String(s), errorResponse(describeError(r, s))]),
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
      schemas: clean(schemas),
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
