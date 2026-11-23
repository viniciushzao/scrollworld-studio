import * as crypto from "crypto";

const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024,
};

/**
 * Hashes a plaintext password using Node's native scrypt with a cryptographically random salt.
 * Format returned: `${saltHex}:${derivedKeyHex}`
 */
export async function hashPassword(password: string): Promise<string> {
  if (!password || typeof password !== "string") {
    throw new Error("A valid password string is required for hashing");
  }

  const salt = crypto.randomBytes(SALT_BYTES).toString("hex");

  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString("hex")}`);
    });
  });
}

/**
 * Securely verifies a candidate password against a stored scrypt hash using constant-time comparison.
 */
export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!password || !storedHash || typeof storedHash !== "string") {
    return false;
  }

  const parts = storedHash.split(":");
  if (parts.length !== 2) {
    return false;
  }

  const [salt, expectedKeyHex] = parts;
  if (!salt || !expectedKeyHex) {
    return false;
  }

  return new Promise((resolve) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }

      try {
        const expectedBuffer = Buffer.from(expectedKeyHex, "hex");
        if (derivedKey.length !== expectedBuffer.length) {
          resolve(false);
          return;
        }

        const match = crypto.timingSafeEqual(derivedKey, expectedBuffer);
        resolve(match);
      } catch {
        resolve(false);
      }
    });
  });
}
