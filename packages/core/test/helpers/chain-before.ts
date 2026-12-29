// Card GV59d6's oracle for the chain's canonical form and its hashes: both as
// they were written at 2494ee39a (log/chain.ts), a hash object a call and the
// members filtered, sorted and joined. A chain written by either verifies with
// the other only while they agree on every byte. Never edited.
import { createHash } from "node:crypto";
import { normalTimestamp } from "../../src/time.ts";

const TIMESTAMP_KEYS = new Set(["ts", "valid_from", "valid_to", "expires"]);

function canon(value: unknown, key: string | null): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new TypeError(`chainCanonical: ${value} is not finite`);
      // ECMAScript's shortest round-trip form, as RFC 8785 uses; -0 is 0.
      return Object.is(value, -0) ? "0" : JSON.stringify(value);
    case "string": {
      if (key !== null && TIMESTAMP_KEYS.has(key)) {
        try {
          return JSON.stringify(normalTimestamp(value));
        } catch {
          // not a timestamp: hashed as it is
        }
      }
      return JSON.stringify(value);
    }
    case "object": {
      if (Array.isArray(value)) return `[${value.map((v) => canon(v, null)).join(",")}]`;
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record)
        .filter((k) => record[k] !== undefined)
        .sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(record[k], k)}`).join(",")}}`;
    }
    default:
      throw new TypeError(`chainCanonical: a ${typeof value} has no canonical form`);
  }
}

const sha256 = (...parts: (string | Uint8Array)[]): Buffer => {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest();
};

export const chainBefore = {
  chainCanonical: (value: unknown): string => canon(value, null),
  leafHash: (record: string): string =>
    sha256(Uint8Array.of(0), Buffer.from(record, "utf8")).toString("hex"),
  nodeHash: (left: string, right: string): string =>
    sha256(Uint8Array.of(1), Buffer.from(left, "hex"), Buffer.from(right, "hex")).toString("hex"),
  chainLink: (prev: string, leaf: string): string =>
    sha256(Uint8Array.of(2), Buffer.from(prev, "hex"), Buffer.from(leaf, "hex")).toString("hex"),
  /** The digest of a tagged canonical value (cutDigest, attestationDigest): `tag` with its newline. */
  tagged: (tag: string, value: unknown): string =>
    `sha256:${sha256(tag, canon(value, null)).toString("hex")}`,
  commitment: (salt: Uint8Array, part: unknown): string =>
    `sha256:${sha256("engram.commitment.v1\n", salt, canon(part, null)).toString("hex")}`,
};
