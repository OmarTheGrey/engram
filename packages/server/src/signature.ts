// The Ed25519 signature check core's verifiers take (card E1.6, ADR 0038):
// a stored checkpoint's or an envelope's signature under the base64 SPKI key
// the log names. Card E8.20 moved it here from packages/cli/src/signing.ts so
// the routes that verify the chain before they answer (POST /erase with a
// receipt, POST /audit/export) check it exactly as the CLI does; signing.ts
// re-exports it. The message is read as UTF-8 text before it is checked, as
// the CLI's signer signs it (signing.ts, signHash over the text).
import { createPublicKey, verify } from "node:crypto";
import type { SignatureCheck } from "@engram/core";

/** A stored base64 SPKI public key as PEM. */
const pemOf = (spki: string) =>
  createPublicKey({ key: Buffer.from(spki, "base64"), format: "der", type: "spki" })
    .export({ type: "spki", format: "pem" })
    .toString();

/** The signature check core's verifier takes, over a stored base64 SPKI key; false on any error. */
export const signatureCheck: SignatureCheck = (message, signature, key) => {
  try {
    const text = Buffer.from(Buffer.from(message).toString("utf8"));
    return verify(null, text, createPublicKey(pemOf(key)), Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
};
