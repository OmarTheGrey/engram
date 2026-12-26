// The gateway's errors (card GV36), in the shape OpenAI's clients read:
// `{"error": {"message", "type", "param", "code"}}`. An error never carries the
// upstream's key, the caller's credential or an upstream's own words about
// either.

/** An answer that is not a completion. */
export class GatewayError extends Error {
  readonly status: number;
  readonly code: string;
  readonly param: string | null;
  readonly headers: Readonly<Record<string, string>>;
  constructor(
    status: number,
    code: string,
    message: string,
    more: { param?: string; headers?: Readonly<Record<string, string>> } = {},
  ) {
    super(message);
    this.name = "GatewayError";
    this.status = status;
    this.code = code;
    this.param = more.param ?? null;
    this.headers = more.headers ?? {};
  }
}

/** OpenAI's error type for a status, which its clients pick their exception by. */
function typeOf(status: number): string {
  if (status === 401) return "authentication_error";
  if (status === 403) return "permission_error";
  if (status === 429) return "rate_limit_error";
  return status >= 500 ? "server_error" : "invalid_request_error";
}

/** The body of an error. */
export const errorBody = (
  status: number,
  code: string,
  message: string,
  param: string | null = null,
) => ({
  error: { message, type: typeOf(status), param, code },
});

/** A GatewayError as a response, with `headers` beside its own. */
export const errorResponse = (e: GatewayError, headers: Readonly<Record<string, string>> = {}) =>
  Response.json(errorBody(e.status, e.code, e.message, e.param), {
    status: e.status,
    headers: { ...headers, ...e.headers },
  });
