import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Password hashing with the runtime's native scrypt (node:crypto, which
 * Workers implement in C++ under nodejs_compat). Better Auth's default on
 * Workers is a pure-JS scrypt that burns several times more CPU per sign-in,
 * enough to hit the Workers CPU limit under load.
 *
 * Same parameters and "salt:key" hex format as Better Auth's default, so
 * hashes made either way verify with the other.
 */
const N = 16384;
const r = 16;
const p = 1;
const dkLen = 64;

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, dkLen, { N, r, p, maxmem: 128 * N * r * 2 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt);
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPassword({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  const [salt, key] = hash.split(":");
  if (!salt || !key) return false;
  const expected = Buffer.from(key, "hex");
  const actual = await derive(password, salt);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
