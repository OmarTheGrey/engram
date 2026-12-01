// AES-256-GCM seal and open of one blob under a data key (card E9.13, ADR
// 0051): the envelope every sealed copy of a person scope's content is.
//
// Copied from packages/remnic-core/src/secure-store/cipher.ts of
// joshuaswarren/remnic at 01adfceedee8faae53e20e899d316e30f033a1cd
// (MIT License, Copyright (c) 2025 Joshua Warren; the notice is in NOTICE and
// the row in docs/absorbed.md), with these changes:
// - no KDF salt in the envelope. Remnic derives each blob's key from a
//   passphrase; here the key is a person scope's random data key (keys.ts),
//   so the layout is [VERSION:1][IV:12][AUTHTAG:16][CIPHERTEXT], and the
//   header bound into the associated data is the version byte alone;
// - no randomness. Core draws none (AGENTS.md; scripts/test
//   core-determinism-rule.test.ts), so the IV is synthetic: the first 96 bits
//   of HMAC-SHA256 under a subkey of the data key over the associated data
//   and the plaintext, the SIV construction of Rogaway and Shrimpton over
//   GCM's counter mode. Two seals of one plaintext under one key and one
//   associated data give one envelope (deterministic encryption: equal
//   content in one item is seen to be equal, nothing else), and two different
//   ones get IVs that collide only by chance (about 2^-48 after 2^24 seals).
//   The encryption and IV subkeys are derived apart from the data key, so the
//   key GCM sees never meets HMAC. Remnic's `iv` override stays, for tests;
// - errors name what failed without the bytes, and `generateSalt` is gone.
// The rest (the version byte, the 96-bit IV and 128-bit tag, the header in
// the associated data, the parse, the single failure for a wrong key and a
// tampered blob) is remnic's.
import { createCipheriv, createDecipheriv, createHmac } from "node:crypto";

/** Current envelope format version. */
export const ENVELOPE_VERSION = 1 as const;

/** GCM nonce length. 96 bits is the NIST-recommended size for AES-GCM. */
export const IV_LENGTH = 12;

/** GCM authentication tag length. 16 bytes (128 bits), the maximum. */
export const AUTH_TAG_LENGTH = 16;

/** Required key length for AES-256. */
export const AES_KEY_LENGTH = 32;

/** Byte offsets of each envelope field. */
export const ENVELOPE_LAYOUT = Object.freeze({
  version: 0,
  iv: 1,
  authTag: 1 + IV_LENGTH,
  ciphertext: 1 + IV_LENGTH + AUTH_TAG_LENGTH,
});

/** Minimum envelope size: header and a zero-length ciphertext. */
export const ENVELOPE_HEADER_SIZE = ENVELOPE_LAYOUT.ciphertext;

export interface SealOptions {
  /** Associated data: authenticated, not encrypted; the same value must be given to `open`. */
  aad?: Uint8Array;
  /**
   * Overrides the synthetic IV. Tests only: GCM is broken if an IV is reused
   * under one key for two different plaintexts.
   */
  iv?: Uint8Array;
}

export interface OpenOptions {
  /** The associated data given to `seal`. */
  aad?: Uint8Array;
}

/** A blob that does not open: malformed, under another key or associated data, or tampered with. */
export class SealError extends Error {
  override readonly name = "SealError";
}

function assertAesKey(key: Uint8Array): void {
  if (!(key instanceof Uint8Array)) throw new SealError("key must be a Uint8Array");
  if (key.length !== AES_KEY_LENGTH)
    throw new SealError(`AES-256-GCM requires a ${AES_KEY_LENGTH}-byte key, got ${key.length}`);
}

/** A subkey of `key` for one use, so the GCM key never meets HMAC. */
function subkey(key: Uint8Array, use: "enc" | "iv"): Buffer {
  return createHmac("sha256", Buffer.from(key)).update(`engram.seal.v1.${use}`).digest();
}

/**
 * The synthetic IV of `plaintext` under `key` and `aad`: HMAC-SHA256 under
 * the IV subkey over the associated data's length (4 bytes, big-endian), the
 * associated data and the plaintext, cut to 96 bits.
 */
export function syntheticIv(key: Uint8Array, plaintext: Uint8Array, aad?: Uint8Array): Buffer {
  assertAesKey(key);
  const a = Buffer.from(aad ?? new Uint8Array(0));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(a.length, 0);
  return createHmac("sha256", subkey(key, "iv"))
    .update(length)
    .update(a)
    .update(Buffer.from(plaintext))
    .digest()
    .subarray(0, IV_LENGTH);
}

/** The header bound into the associated data: the version byte. */
function buildHeaderAad(): Buffer {
  return Buffer.of(ENVELOPE_VERSION);
}

/** Encrypts `plaintext` under `key` and returns the sealed envelope. */
export function seal(key: Uint8Array, plaintext: Uint8Array, options: SealOptions = {}): Buffer {
  assertAesKey(key);
  if (!(plaintext instanceof Uint8Array)) throw new SealError("plaintext must be a Uint8Array");
  let iv: Uint8Array;
  if (options.iv) {
    if (options.iv.length !== IV_LENGTH)
      throw new SealError(`iv must be ${IV_LENGTH} bytes, got ${options.iv.length}`);
    iv = options.iv;
  } else {
    iv = syntheticIv(key, plaintext, options.aad);
  }
  const cipher = createCipheriv("aes-256-gcm", subkey(key, "enc"), Buffer.from(iv), {
    authTagLength: AUTH_TAG_LENGTH,
  });
  // The header (the version byte) is bound into the associated data, so a
  // blob whose version is changed does not open; the caller's follows it.
  const headerAad = buildHeaderAad();
  cipher.setAAD(options.aad ? Buffer.concat([headerAad, Buffer.from(options.aad)]) : headerAad);
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(plaintext)), cipher.final()]);
  const authTag = cipher.getAuthTag();
  if (authTag.length !== AUTH_TAG_LENGTH)
    throw new SealError(`unexpected auth tag length: ${authTag.length}`);
  const envelope = Buffer.alloc(ENVELOPE_HEADER_SIZE + ciphertext.length);
  envelope.writeUInt8(ENVELOPE_VERSION, ENVELOPE_LAYOUT.version);
  Buffer.from(iv).copy(envelope, ENVELOPE_LAYOUT.iv);
  authTag.copy(envelope, ENVELOPE_LAYOUT.authTag);
  ciphertext.copy(envelope, ENVELOPE_LAYOUT.ciphertext);
  return envelope;
}

/** An envelope's fields, not decrypted. */
export interface ParsedEnvelope {
  version: number;
  iv: Buffer;
  authTag: Buffer;
  ciphertext: Buffer;
}

/** Parses an envelope into its fields without decrypting; throws SealError on malformed input. */
export function parseEnvelope(envelope: Uint8Array): ParsedEnvelope {
  if (!(envelope instanceof Uint8Array)) throw new SealError("envelope must be a Uint8Array");
  if (envelope.length < ENVELOPE_HEADER_SIZE)
    throw new SealError(
      `envelope too short: need at least ${ENVELOPE_HEADER_SIZE} bytes, got ${envelope.length}`,
    );
  const buf = Buffer.from(envelope.buffer, envelope.byteOffset, envelope.byteLength);
  const version = buf.readUInt8(ENVELOPE_LAYOUT.version);
  if (version !== ENVELOPE_VERSION)
    throw new SealError(
      `unsupported envelope version: ${version} (this build supports ${ENVELOPE_VERSION})`,
    );
  return {
    version,
    iv: buf.subarray(ENVELOPE_LAYOUT.iv, ENVELOPE_LAYOUT.iv + IV_LENGTH),
    authTag: buf.subarray(ENVELOPE_LAYOUT.authTag, ENVELOPE_LAYOUT.authTag + AUTH_TAG_LENGTH),
    ciphertext: buf.subarray(ENVELOPE_LAYOUT.ciphertext),
  };
}

/**
 * Decrypts an envelope and returns the plaintext. Throws SealError, one
 * error for every cause: a malformed envelope, a wrong key, a tampered
 * byte, another associated data.
 */
export function open(key: Uint8Array, envelope: Uint8Array, options: OpenOptions = {}): Buffer {
  assertAesKey(key);
  const parsed = parseEnvelope(envelope);
  const decipher = createDecipheriv("aes-256-gcm", subkey(key, "enc"), parsed.iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(parsed.authTag);
  const headerAad = buildHeaderAad();
  decipher.setAAD(options.aad ? Buffer.concat([headerAad, Buffer.from(options.aad)]) : headerAad);
  try {
    return Buffer.concat([decipher.update(parsed.ciphertext), decipher.final()]);
  } catch {
    throw new SealError("the envelope does not authenticate under this key and associated data");
  }
}
