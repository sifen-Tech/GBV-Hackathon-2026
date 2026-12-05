import crypto from "crypto";

const ENCRYPTED_PREFIX = "enc:";
const DEFAULT_VERSION = "v1";
const NONCE_BYTES = 12; // 96-bit recommended GCM nonce
const TAG_BYTES = 16; // 128-bit GCM auth tag
const KEY_BYTES = 32; // 256-bit AES key

export interface EncryptedEnvelope {
  v: string;
  iv: string;
  tag: string;
  ct: string;
}

function parseKeyMaterial(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  const b64 = Buffer.from(trimmed, "base64");
  if (b64.length === KEY_BYTES) {
    return b64;
  }
  throw new Error(
    "CONVERSATION_ENCRYPTION_KEY must be a 32-byte key encoded as 64 hex characters or 44-char base64.",
  );
}

function loadKeyRing(): { activeVersion: string; keys: Map<string, Buffer> } {
  const keys = new Map<string, Buffer>();
  const activeVersion =
    process.env.CONVERSATION_ENCRYPTION_KEY_VERSION?.trim() || DEFAULT_VERSION;

  const primaryRaw = process.env.CONVERSATION_ENCRYPTION_KEY?.trim();
  if (primaryRaw) {
    keys.set(activeVersion, parseKeyMaterial(primaryRaw));
  }

  const keyringJson = process.env.CONVERSATION_ENCRYPTION_KEYS_JSON?.trim();
  if (keyringJson) {
    let parsed: Record<string, string>;
    try {
      parsed = JSON.parse(keyringJson);
    } catch {
      throw new Error(
        "CONVERSATION_ENCRYPTION_KEYS_JSON must be valid JSON mapping version -> key.",
      );
    }
    for (const [ver, val] of Object.entries(parsed)) {
      if (typeof val === "string" && val.trim()) {
        keys.set(ver, parseKeyMaterial(val));
      }
    }
  }

  if (!keys.has(activeVersion)) {
    throw new Error(
      `Conversation encryption key is not configured for active version "${activeVersion}". Set CONVERSATION_ENCRYPTION_KEY.`,
    );
  }

  return { activeVersion, keys };
}

/**
 * Validates that the active conversation/profile encryption key is configured.
 */
export function assertEncryptionConfigured(): void {
  loadKeyRing();
}

function getKeyForVersion(version: string): Buffer {
  const { keys } = loadKeyRing();
  const key = keys.get(version);
  if (!key) {
    throw new Error(
      `No encryption key available for key version "${version}".`,
    );
  }
  return key;
}

function getBlindIndexKey(): Buffer {
  const explicit = process.env.CONFIDENTIAL_LOOKUP_KEY?.trim();
  if (explicit) {
    return parseKeyMaterial(explicit);
  }
  const { activeVersion, keys } = loadKeyRing();
  const masterKey = keys.get(activeVersion)!;
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      masterKey,
      Buffer.from("safelink-blind-index-salt-v1", "utf8"),
      Buffer.from("safelink-confidential-lookup", "utf8"),
      KEY_BYTES,
    ),
  );
}

export function isEncryptedString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith(ENCRYPTED_PREFIX) &&
    value.split(":").length === 5
  );
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.v === "string" &&
    typeof obj.iv === "string" &&
    typeof obj.tag === "string" &&
    typeof obj.ct === "string"
  );
}

/**
 * Encrypts a UTF-8 string using AES-256-GCM with a fresh 96-bit CSPRNG nonce.
 * Returns both structured metadata and a canonical versioned string format.
 */
export function encryptEnvelope(
  plaintext: string,
  aad?: string,
): EncryptedEnvelope {
  const { activeVersion, keys } = loadKeyRing();
  const key = keys.get(activeVersion)!;
  const iv = crypto.randomBytes(NONCE_BYTES);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  });
  if (aad) {
    cipher.setAAD(Buffer.from(aad, "utf8"));
  }

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return {
    v: activeVersion,
    iv: iv.toString("base64url"),
    tag: tag.toString("base64url"),
    ct: encrypted.toString("base64url"),
  };
}

export function decryptEnvelope(
  envelope: EncryptedEnvelope,
  aad?: string,
): string {
  const key = getKeyForVersion(envelope.v);
  const iv = Buffer.from(envelope.iv, "base64url");
  const tag = Buffer.from(envelope.tag, "base64url");
  const ct = Buffer.from(envelope.ct, "base64url");

  if (iv.length !== NONCE_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("Malformed encrypted payload metadata.");
  }

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  });
  if (aad) {
    decipher.setAAD(Buffer.from(aad, "utf8"));
  }
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
  return decrypted.toString("utf8");
}

/**
 * Encrypts a string into a self-describing versioned envelope string:
 * `enc:<version>:<nonce_b64url>:<tag_b64url>:<ciphertext_b64url>`
 */
export function encryptString(plaintext: string, aad?: string): string {
  if (isEncryptedString(plaintext)) {
    return plaintext;
  }
  const env = encryptEnvelope(plaintext, aad);
  return `${ENCRYPTED_PREFIX}${env.v}:${env.iv}:${env.tag}:${env.ct}`;
}

/**
 * Decrypts a versioned envelope string. If `allowLegacyPlaintext` is true
 * (default) and the input is not in `enc:` format, returns it as-is so legacy
 * unencrypted records can still be read without deleting user data.
 */
export function decryptString(
  storedValue: string,
  options?: { aad?: string; allowLegacyPlaintext?: boolean },
): string {
  if (typeof storedValue !== "string") return "";
  if (!storedValue) return "";

  if (!storedValue.startsWith(ENCRYPTED_PREFIX)) {
    if (options?.allowLegacyPlaintext === false) {
      throw new Error("Expected encrypted string payload.");
    }
    return storedValue;
  }

  const parts = storedValue.split(":");
  if (parts.length !== 5) {
    throw new Error("Malformed encrypted string format.");
  }

  const [, v, iv, tag, ct] = parts;
  return decryptEnvelope({ v, iv, tag, ct }, options?.aad);
}

export function encryptNullableString(
  value: string | null | undefined,
  aad?: string,
): string | null {
  if (value === null || value === undefined) return null;
  if (value === "") return "";
  return encryptString(value, aad);
}

export function decryptNullableString(
  value: string | null | undefined,
  options?: { aad?: string; allowLegacyPlaintext?: boolean },
): string | null {
  if (value === null || value === undefined) return null;
  if (value === "") return "";
  return decryptString(value, options);
}

export function encryptJson(payload: unknown, aad?: string): EncryptedEnvelope {
  return encryptEnvelope(JSON.stringify(payload), aad);
}

export function decryptJson<T>(
  envelope: EncryptedEnvelope,
  aad?: string,
): T {
  const raw = decryptEnvelope(envelope, aad);
  return JSON.parse(raw) as T;
}

const BINARY_MAGIC = Buffer.from("SFENC1", "ascii");

/**
 * Encrypts binary data (e.g. GridFS voice notes) with AES-256-GCM.
 * Format: "SFENC1" (6B) | versionLen (1B) | version | iv (12B) | tag (16B) | ciphertext
 */
export function encryptBuffer(plaintext: Buffer, aad?: string): Buffer {
  const { activeVersion, keys } = loadKeyRing();
  const key = keys.get(activeVersion)!;
  const versionBuf = Buffer.from(activeVersion, "utf8");
  if (versionBuf.length === 0 || versionBuf.length > 32) {
    throw new Error("Invalid encryption key version length.");
  }

  const iv = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  });
  if (aad) {
    cipher.setAAD(Buffer.from(aad, "utf8"));
  }

  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([
    BINARY_MAGIC,
    Buffer.from([versionBuf.length]),
    versionBuf,
    iv,
    tag,
    encrypted,
  ]);
}

export function isEncryptedBuffer(buf: Buffer): boolean {
  return buf.length >= BINARY_MAGIC.length + 1 + NONCE_BYTES + TAG_BYTES &&
    buf.subarray(0, BINARY_MAGIC.length).equals(BINARY_MAGIC);
}

export function decryptBuffer(
  payload: Buffer,
  options?: { aad?: string; allowLegacyPlaintext?: boolean },
): Buffer {
  if (!isEncryptedBuffer(payload)) {
    if (options?.allowLegacyPlaintext === false) {
      throw new Error("Expected encrypted binary payload.");
    }
    return payload;
  }

  let offset = BINARY_MAGIC.length;
  const verLen = payload.readUInt8(offset);
  offset += 1;

  if (payload.length < offset + verLen + NONCE_BYTES + TAG_BYTES) {
    throw new Error("Malformed encrypted binary payload.");
  }

  const version = payload.subarray(offset, offset + verLen).toString("utf8");
  offset += verLen;

  const iv = payload.subarray(offset, offset + NONCE_BYTES);
  offset += NONCE_BYTES;

  const tag = payload.subarray(offset, offset + TAG_BYTES);
  offset += TAG_BYTES;

  const ct = payload.subarray(offset);
  const key = getKeyForVersion(version);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  });
  if (options?.aad) {
    decipher.setAAD(Buffer.from(options.aad, "utf8"));
  }
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

/**
 * Computes a keyed HMAC-SHA256 blind index for exact-match lookups
 * on encrypted fields (e.g., ConfidentialProfile email/phone) without storing plaintext.
 */
export function computeBlindIndex(value: string): string {
  const key = getBlindIndexKey();
  return crypto
    .createHmac("sha256", key)
    .update(value.trim().toLowerCase(), "utf8")
    .digest("hex");
}
