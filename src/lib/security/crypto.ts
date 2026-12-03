/**
 * Application-Layer Data-at-Rest Encryption (OWASP A02 / A08)
 *
 * Uses Node.js built-in AES-256-GCM authenticated encryption with:
 * - 256-bit secret key from DATA_ENCRYPTION_KEY (64 hex chars or base64 32 bytes)
 * - Optional DATA_ENCRYPTION_KEY_PREVIOUS for zero-downtime key rotation
 * - Unique random 96-bit IV per encryption call
 * - 128-bit GCM authentication tag
 * - Additional Authenticated Data (AAD) binding ciphertext to tenant + record ID
 */
import crypto from "node:crypto";

const TEXT_PREFIX = "enc:v1:";
const BIN_MAGIC = Buffer.from("TLN1", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("Encryption utilities must only execute on the server.");
  }
}

function parseKey(raw: string, envName: string): Buffer {
  const trimmed = raw.trim();
  const buf = /^[0-9a-fA-F]{64}$/.test(trimmed)
    ? Buffer.from(trimmed, "hex")
    : Buffer.from(trimmed, "base64");

  if (buf.length !== 32) {
    throw new Error(`${envName} must decode to exactly 32 bytes (256 bits) for AES-256-GCM.`);
  }
  return buf;
}

function getActiveKeys(): Buffer[] {
  assertServerOnly();
  const primaryRaw = process.env.DATA_ENCRYPTION_KEY;
  if (!primaryRaw) {
    throw new Error(
      "DATA_ENCRYPTION_KEY is not configured. Provide a 32-byte hex or base64 key."
    );
  }

  const keys = [parseKey(primaryRaw, "DATA_ENCRYPTION_KEY")];
  const prevRaw = process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
  if (prevRaw && prevRaw.trim().length > 0) {
    keys.push(parseKey(prevRaw, "DATA_ENCRYPTION_KEY_PREVIOUS"));
  }
  return keys;
}

export function isEncryptedText(value: string): boolean {
  return value.startsWith(TEXT_PREFIX);
}

export function encryptText(plaintext: string, aad: string): string {
  const [primaryKey] = getActiveKeys();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", primaryKey, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${TEXT_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptText(value: string, aad: string): string {
  if (!isEncryptedText(value)) {
    return value;
  }

  const parts = value.slice(TEXT_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted text envelope.");
  }

  const iv = Buffer.from(parts[0], "base64url");
  const tag = Buffer.from(parts[1], "base64url");
  const ciphertext = Buffer.from(parts[2], "base64url");

  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("Invalid IV or auth tag length in encrypted text.");
  }

  const keys = getActiveKeys();
  const aadBuf = Buffer.from(aad, "utf8");

  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(aadBuf);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return plain.toString("utf8");
    } catch {
      // Try next key during key rotation
    }
  }

  throw new Error("Failed to authenticate or decrypt ciphertext.");
}

export function isEncryptedBuffer(payload: Buffer): boolean {
  return payload.length >= BIN_MAGIC.length + IV_BYTES + TAG_BYTES && payload.subarray(0, 4).equals(BIN_MAGIC);
}

export function encryptBuffer(plain: Buffer, aad: string): Buffer {
  const [primaryKey] = getActiveKeys();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", primaryKey, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));

  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([BIN_MAGIC, iv, tag, ciphertext]);
}

export function decryptBuffer(payload: Buffer, aad: string): Buffer {
  if (!isEncryptedBuffer(payload)) {
    return payload;
  }

  const iv = payload.subarray(4, 4 + IV_BYTES);
  const tag = payload.subarray(4 + IV_BYTES, 4 + IV_BYTES + TAG_BYTES);
  const ciphertext = payload.subarray(4 + IV_BYTES + TAG_BYTES);

  const keys = getActiveKeys();
  const aadBuf = Buffer.from(aad, "utf8");

  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(aadBuf);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      // Try next key during key rotation
    }
  }

  throw new Error("Failed to authenticate or decrypt binary payload.");
}
