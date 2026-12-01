// The key provider of the erasure-residue check under shred (card E9.13,
// ADR 0051): AES-256-GCM wraps under an operator key held in memory, with the
// associated data core passes, and every byte it draws (the operator key, each
// data key, each wrap's 96-bit nonce) from SHA-256 over the run's seed and a
// counter, so two runs write the same bytes (AGENTS.md rule 6) and no two
// wraps share a nonce. A check's provider, never a real one: its operator key
// is derived from a public seed.
import { createCipheriv, createDecipheriv, createHash } from "node:crypto";
import type { KeyProvider } from "@engram/core";

export function seededKeyProvider(seed: number): KeyProvider {
  let counter = 0;
  const draw = (n: number) =>
    new Uint8Array(
      createHash("sha256").update(`x19/keys/${seed}/${counter++}`).digest().subarray(0, n),
    );
  const kek = draw(32);
  return {
    kek: "x19-operator",
    alg: "aes-256-gcm",
    newDataKey: () => draw(32),
    wrap(dataKey, aad) {
      const nonce = draw(12);
      const cipher = createCipheriv("aes-256-gcm", kek, nonce);
      cipher.setAAD(aad);
      const body = Buffer.concat([cipher.update(dataKey), cipher.final()]);
      return new Uint8Array(Buffer.concat([nonce, body, cipher.getAuthTag()]));
    },
    unwrap(wrapped, aad, id) {
      if (id !== "x19-operator") throw new Error(`no operator key ${id}`);
      const decipher = createDecipheriv("aes-256-gcm", kek, wrapped.subarray(0, 12));
      decipher.setAAD(aad);
      decipher.setAuthTag(wrapped.subarray(wrapped.length - 16));
      return new Uint8Array(
        Buffer.concat([
          decipher.update(wrapped.subarray(12, wrapped.length - 16)),
          decipher.final(),
        ]),
      );
    },
  };
}
