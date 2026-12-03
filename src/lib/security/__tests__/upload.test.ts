import { describe, it, expect } from "vitest";
import { detectImageMimeFromBytes, validateUploadedImage } from "../upload";

describe("Magic-byte image upload validation (OWASP A03 / A04)", () => {
  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const validWebp = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

  it("detects valid JPEG, PNG, and WebP magic headers", () => {
    expect(detectImageMimeFromBytes(validJpeg)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(validPng)).toBe("image/png");
    expect(detectImageMimeFromBytes(validWebp)).toBe("image/webp");
  });

  it("rejects SVG, HTML, and spoofed image MIME headers", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(detectImageMimeFromBytes(svg)).toBeNull();

    expect(validateUploadedImage(svg, "image/svg+xml").ok).toBe(false);
    expect(validateUploadedImage(svg, "image/jpeg").ok).toBe(false);
    expect(validateUploadedImage(Buffer.alloc(0), "image/jpeg").ok).toBe(false);
    expect(validateUploadedImage(validJpeg, "image/jpeg", 5).ok).toBe(false);
  });

  it("accepts valid images within size bounds", () => {
    const res = validateUploadedImage(validPng, "image/png");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.detectedMime).toBe("image/png");
    }
  });
});
