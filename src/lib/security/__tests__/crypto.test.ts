import { describe, it, expect, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import {
  encryptText,
  decryptText,
  isEncryptedText,
  encryptBuffer,
  decryptBuffer,
  isEncryptedBuffer,
} from "../crypto";

describe("AES-256-GCM at-rest encryption (OWASP A02 / A08)", () => {
  const keyA = crypto.randomBytes(32).toString("hex");
  const keyB = crypto.randomBytes(32).toString("base64");
  const origKey = process.env.DATA_ENCRYPTION_KEY;
  const origPrev = process.env.DATA_ENCRYPTION_KEY_PREVIOUS;

  beforeEach(() => {
    process.env.DATA_ENCRYPTION_KEY = keyA;
    delete process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
  });

  afterEach(() => {
    if (origKey !== undefined) process.env.DATA_ENCRYPTION_KEY = origKey;
    else delete process.env.DATA_ENCRYPTION_KEY;
    if (origPrev !== undefined) process.env.DATA_ENCRYPTION_KEY_PREVIOUS = origPrev;
    else delete process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
  });

  it("encrypts and decrypts text with unique random IVs per call", () => {
    const aad = "customer_phone:store-1:cust-1";
    const c1 = encryptText("09171234567", aad);
    const c2 = encryptText("09171234567", aad);

    expect(isEncryptedText(c1)).toBe(true);
    expect(c1).not.toContain("09171234567");
    expect(c1).not.toBe(c2);
    expect(decryptText(c1, aad)).toBe("09171234567");
    expect(decryptText(c2, aad)).toBe("09171234567");
  });

  it("passes legacy plaintext through on decryptText without failing", () => {
    expect(isEncryptedText("09171234567")).toBe(false);
    expect(decryptText("09171234567", "customer_phone:store-1:cust-1")).toBe("09171234567");
  });

  it("rejects tampered ciphertext or mismatched AAD (OWASP A08)", () => {
    const ct = encryptText("09171234567", "customer_phone:store-1:cust-1");
    expect(() => decryptText(ct, "customer_phone:store-2:cust-9")).toThrow();

    const parts = ct.split(":");
    const corrupted = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]}:${parts[4].slice(0, -2)}AA`;
    expect(() => decryptText(corrupted, "customer_phone:store-1:cust-1")).toThrow();
  });

  it("supports zero-downtime key rotation via DATA_ENCRYPTION_KEY_PREVIOUS", () => {
    const aad = "reminder_msg:store-1:cust-1";
    const oldCipher = encryptText("Paalala po sa ₱120.00", aad);

    // Rotate to keyB while keeping keyA as previous
    process.env.DATA_ENCRYPTION_KEY = keyB;
    process.env.DATA_ENCRYPTION_KEY_PREVIOUS = keyA;

    expect(decryptText(oldCipher, aad)).toBe("Paalala po sa ₱120.00");
    const newCipher = encryptText("New encrypted text", aad);
    expect(decryptText(newCipher, aad)).toBe("New encrypted text");
  });

  it("fails closed when DATA_ENCRYPTION_KEY is missing or wrong length", () => {
    delete process.env.DATA_ENCRYPTION_KEY;
    expect(() => encryptText("secret", "aad")).toThrow(/DATA_ENCRYPTION_KEY/);

    process.env.DATA_ENCRYPTION_KEY = "too-short";
    expect(() => encryptText("secret", "aad")).toThrow(/32 bytes/);
  });

  it("encrypts and decrypts binary notebook photo buffers with TLN1 envelope", () => {
    const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const aad = "page:store-1:page-1";
    const encrypted = encryptBuffer(jpegBytes, aad);

    expect(isEncryptedBuffer(encrypted)).toBe(true);
    expect(encrypted.subarray(0, 4).toString("ascii")).toBe("TLN1");
    expect(decryptBuffer(encrypted, aad).equals(jpegBytes)).toBe(true);

    // Legacy unencrypted buffer passes through unchanged
    expect(isEncryptedBuffer(jpegBytes)).toBe(false);
    expect(decryptBuffer(jpegBytes, aad).equals(jpegBytes)).toBe(true);

    // Wrong AAD fails closed
    expect(() => decryptBuffer(encrypted, "page:store-2:page-1")).toThrow();
  });
});
