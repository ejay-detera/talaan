/**
 * Uploaded Image Validation via Magic Bytes & MIME Allowlist (OWASP A03 / A04)
 * Blocks SVG/HTML uploads and spoofed Content-Type headers before sharp/storage.
 */

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

const ALLOWED_MIMES = new Set<string>(["image/jpeg", "image/png", "image/webp"]);

export function detectImageMimeFromBytes(buf: Buffer): AllowedImageMime | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export type ImageValidationResult =
  | { ok: true; detectedMime: AllowedImageMime }
  | { ok: false; message: string };

export function validateUploadedImage(
  buf: Buffer,
  declaredMime: string,
  maxBytes = 10 * 1024 * 1024
): ImageValidationResult {
  if (buf.length === 0) {
    return { ok: false, message: "Uploaded image file is empty." };
  }

  if (buf.length > maxBytes) {
    return { ok: false, message: "Image exceeds the 10 MB size limit." };
  }

  if (declaredMime && !ALLOWED_MIMES.has(declaredMime.toLowerCase())) {
    return {
      ok: false,
      message: "Only JPEG, PNG, and WebP images are allowed.",
    };
  }

  const detectedMime = detectImageMimeFromBytes(buf);
  if (!detectedMime) {
    return {
      ok: false,
      message: "File content is not a valid JPEG, PNG, or WebP image.",
    };
  }

  return { ok: true, detectedMime };
}
