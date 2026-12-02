import { describe, expect, it } from "vitest";
import { detectImageMimeFromBytes } from "@/modules/themes/storage-upload.service";

describe("Binary image magic-byte validation", () => {
  it("accepts genuine PNG, JPEG, and WebP buffers", () => {
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const jpg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const webp = Buffer.from("RIFF\x00\x00\x00\x00WEBP", "ascii");

    expect(detectImageMimeFromBytes(png)).toBe("image/png");
    expect(detectImageMimeFromBytes(jpg)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(webp)).toBe("image/webp");
  });

  it("rejects spoofed SVG, HTML, or executable payloads", () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const html = Buffer.from("<!DOCTYPE html><html><script>evil()</script></html>");
    const elf = Buffer.from([
      0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);

    expect(detectImageMimeFromBytes(svg)).toBeNull();
    expect(detectImageMimeFromBytes(html)).toBeNull();
    expect(detectImageMimeFromBytes(elf)).toBeNull();
    expect(detectImageMimeFromBytes(Buffer.from([0x89, 0x50]))).toBeNull();
  });
});
