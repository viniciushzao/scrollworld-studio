import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";

const CIPHERTEXT_PREFIX = "enc:v";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export interface Keyring {
  currentVersion: number;
  keys: Readonly<Record<number, Buffer>>;
}

export function assertValidKeyring(keyring: Keyring): void {
  const activeKey = keyring.keys[keyring.currentVersion];
  if (!activeKey || activeKey.byteLength !== 32) {
    throw new Error(
      `Invalid active AES-256 key for version ${keyring.currentVersion}: expected 32 bytes.`
    );
  }
  for (const [ver, key] of Object.entries(keyring.keys)) {
    if (key.byteLength !== 32) {
      throw new Error(`Invalid AES-256 key for version ${ver}: expected 32 bytes.`);
    }
  }
}

export function isEncryptedField(value: unknown): value is string {
  return typeof value === "string" && /^enc:v\d+:[A-Za-z0-9+/=]+$/.test(value);
}

/**
 * Always encrypts plaintext with AES-256-GCM, versioned prefix (`enc:v{N}:...`),
 * and optional AAD binding (`context`) to prevent cross-column ciphertext transplant.
 */
export function encryptField(
  plaintext: string,
  keyring: Keyring,
  aadContext?: string
): string {
  assertValidKeyring(keyring);

  const version = keyring.currentVersion;
  const key = keyring.keys[version];
  if (!key) {
    throw new Error(`Missing encryption key for version v${version}`);
  }
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  if (aadContext) {
    cipher.setAAD(Buffer.from(aadContext, "utf8"));
  }

  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, authTag, ciphertext]).toString("base64");
  return `${CIPHERTEXT_PREFIX}${version}:${packed}`;
}

/**
 * Decrypts a versioned AES-256-GCM field using the keyring entry matching its version.
 */
export function decryptField(
  encoded: string,
  keyring: Keyring,
  aadContext?: string
): string {
  assertValidKeyring(keyring);
  if (!encoded.startsWith(CIPHERTEXT_PREFIX)) {
    throw new Error("Malformed encrypted field: missing enc:v{N}: prefix.");
  }

  const sepIdx = encoded.indexOf(":", CIPHERTEXT_PREFIX.length);
  if (sepIdx === -1) {
    throw new Error("Malformed encrypted field: missing payload separator.");
  }

  const version = Number(encoded.slice(CIPHERTEXT_PREFIX.length, sepIdx));
  const key = keyring.keys[version];
  if (!key) {
    throw new Error(`Unknown encryption key version: v${version}`);
  }

  const raw = Buffer.from(encoded.slice(sepIdx + 1), "base64");
  if (raw.byteLength < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error("Malformed encrypted field: payload too short.");
  }

  const iv = raw.subarray(0, IV_LENGTH);
  const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  if (aadContext) {
    decipher.setAAD(Buffer.from(aadContext, "utf8"));
  }
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/**
 * Computes a domain-separated, key-versioned HMAC-SHA256 blind index
 * with CPF digit normalization when domain is "cpf".
 */
export function computeBlindIndex(
  blindKey: Buffer,
  normalizedValue: string,
  domain: string = "cpf",
  keyVersion: number = 1
): string {
  if (blindKey.byteLength < 32) {
    throw new Error("Blind index HMAC key must be at least 32 bytes.");
  }
  if (!Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new Error("Blind index keyVersion must be an integer >= 1.");
  }
  const canonical =
    domain === "cpf"
      ? normalizedValue.replace(/\D/g, "")
      : normalizedValue.trim().toLowerCase();
  if (!canonical) {
    throw new Error(`Cannot compute blind index for empty canonical value in domain "${domain}".`);
  }
  const digest = createHmac("sha256", blindKey)
    .update(`${domain}:${canonical}`, "utf8")
    .digest("hex");
  return `v${keyVersion}:${domain}:${digest}`;
}

/**
 * Loads AES-256-GCM keyring from `PRIVACY_FIELD_KEY_V{N}` env vars (`N >= 1`).
 * Fails loudly on unversioned keys, empty values, V0, malformed hex keys, or invalid active version.
 */
export function loadPrivacyKeyringFromEnv(): Keyring | null {
  const keys: Record<number, Buffer> = {};
  let maxVersion = 0;

  for (const envName of Object.keys(process.env)) {
    if (envName === "PRIVACY_FIELD_KEY") {
      throw new Error("PRIVACY_FIELD_KEY must be versioned as PRIVACY_FIELD_KEY_V1 (or higher).");
    }
    const match = /^PRIVACY_FIELD_KEY_V(\d+)$/.exec(envName);
    if (!match) continue;
    const rawValue = process.env[envName];
    if (rawValue === undefined) continue;
    const rawHex = rawValue.trim();
    if (!rawHex) {
      throw new Error(`${envName} is defined but empty.`);
    }
    const version = Number(match[1]);
    if (version < 1) {
      throw new Error(`${envName} must use version >= 1.`);
    }
    if (!/^[0-9a-fA-F]{64}$/.test(rawHex)) {
      throw new Error(`${envName} must be exactly 64 hex characters (32 bytes).`);
    }
    keys[version] = Buffer.from(rawHex, "hex");
    if (version > maxVersion) {
      maxVersion = version;
    }
  }

  if (maxVersion === 0) return null;

  const rawActiveEnv = process.env.PRIVACY_FIELD_ACTIVE_VERSION;
  if (rawActiveEnv !== undefined && !rawActiveEnv.trim()) {
    throw new Error("PRIVACY_FIELD_ACTIVE_VERSION is defined but empty.");
  }
  const rawActive = rawActiveEnv?.trim();
  const currentVersion = rawActive ? Number(rawActive) : maxVersion;
  if (!Number.isInteger(currentVersion) || !keys[currentVersion]) {
    throw new Error(
      `PRIVACY_FIELD_ACTIVE_VERSION=${rawActive ?? ""} does not match any loaded PRIVACY_FIELD_KEY_V* key.`
    );
  }
  return { currentVersion, keys };
}
