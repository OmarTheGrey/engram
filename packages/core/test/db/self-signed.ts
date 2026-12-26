// A self-signed certificate for `localhost` and 127.0.0.1, made on the spot for
// the TLS tests (card GV21's second review), so no private key is committed and
// no openssl is needed: node:crypto signs a certificate written here in DER
// (X.509 v3, RFC 5280), valid for ten years, its key an EC P-256 one.
import { generateKeyPairSync, sign } from "node:crypto";

/** One DER value: its tag, its length, its bytes. */
function der(tag: number, ...parts: Uint8Array[]): Buffer {
  const body = Buffer.concat(parts);
  const n = body.length;
  const length = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, Math.floor(n / 256), n % 256];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
}
const seq = (...parts: Uint8Array[]) => der(0x30, ...parts);
const oid = (...bytes: number[]) => der(0x06, Buffer.from(bytes));
const bits = (bytes: Uint8Array) => der(0x03, Buffer.from([0]), bytes);
const octets = (bytes: Uint8Array) => der(0x04, bytes);
const utcTime = (d: Date) =>
  der(0x17, Buffer.from(`${d.toISOString().replace(/[-:T]/g, "").slice(2, 14)}Z`));

const ECDSA_SHA256 = seq(oid(0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02));
const COMMON_NAME = oid(0x55, 0x04, 0x03);
const SUBJECT_ALT_NAME = oid(0x55, 0x1d, 0x11);
const BASIC_CONSTRAINTS = oid(0x55, 0x1d, 0x13);
const TRUE = Buffer.from([0x01, 0x01, 0xff]);

export interface SelfSigned {
  /** PEM. */
  key: string;
  /** PEM. */
  cert: string;
}

export function selfSigned(): SelfSigned {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const name = seq(der(0x31, seq(COMMON_NAME, der(0x0c, Buffer.from("localhost")))));
  const now = Date.now();
  const year = 365 * 24 * 3600 * 1000;
  const extensions = seq(
    seq(BASIC_CONSTRAINTS, TRUE, octets(seq(TRUE))),
    seq(
      SUBJECT_ALT_NAME,
      octets(seq(der(0x82, Buffer.from("localhost")), der(0x87, Buffer.from([127, 0, 0, 1])))),
    ),
  );
  const tbs = seq(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.from([1])),
    ECDSA_SHA256,
    name,
    seq(utcTime(new Date(now - year / 365)), utcTime(new Date(now + 10 * year))),
    name,
    publicKey.export({ type: "spki", format: "der" }),
    der(0xa3, extensions),
  );
  const cert = seq(tbs, ECDSA_SHA256, bits(sign("sha256", tbs, privateKey)));
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    cert: `-----BEGIN CERTIFICATE-----\n${cert.toString("base64").replace(/(.{64})/g, "$1\n")}\n-----END CERTIFICATE-----\n`,
  };
}
