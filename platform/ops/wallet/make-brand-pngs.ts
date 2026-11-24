/**
 * Wallet brand assets — reproducible generator (floor row 30, 2026-11-24).
 *
 * R5 provenance discipline: the four .pkpass image files (icon, icon@2x,
 * logo, logo@2x) are PROGRAMMATICALLY generated brand marks — the TicketHive
 * launch palette (ink #221a12, gold #f6c453) drawn as a "T" monogram plus
 * the five-bar audio mark. Nothing here is third-party art. Running this
 * script again reproduces the committed PNGs byte-for-byte (deterministic
 * zlib + fixed pixels), which is exactly what the clean-room audit checks.
 *
 * Usage:  bun platform/ops/wallet/make-brand-pngs.ts
 * Output: mini-services/engine-core/assets/wallet/{icon,icon@2x,logo,logo@2x}.png
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const INK: [number, number, number] = [0x22, 0x1a, 0x12]; // #221a12 launch ink
const GOLD: [number, number, number] = [0xf6, 0xc4, 0x53]; // #f6c453 launch gold
const OUT = join(dirname(import.meta.path), "..", "..", "..", "mini-services", "engine-core", "assets", "wallet");

/* ---------------- minimal PNG encoder (8-bit RGBA, filter 0) ---------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/** Encode `w×h` RGBA pixels as a PNG. */
function png(w: number, h: number, pixels: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter: none
    pixels.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ---------------- the marks ---------------- */

type RGBA = [number, number, number, number];
const px = (rgb: [number, number, number], a = 255): RGBA => [rgb[0], rgb[1], rgb[2], a];

/** icon: ink tile with 2px cut corners, gold "T" monogram. Base 29×29. */
function iconPixels(s: number): { w: number; h: number; pixels: Buffer } {
  const W = 29 * s;
  const H = 29 * s;
  const p = Buffer.alloc(W * H * 4);
  const put = (x: number, y: number, c: RGBA) => {
    const i = (y * W + x) * 4;
    p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2]; p[i + 3] = c[3];
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const cut = 2 * s; // rounded-corner mask
      const inCorner = (x < cut && y < cut && x + y < cut) ||
        (x >= W - cut && y < cut && (W - 1 - x) + y < cut) ||
        (x < cut && y >= H - cut && x + (H - 1 - y) < cut) ||
        (x >= W - cut && y >= H - cut && (W - 1 - x) + (H - 1 - y) < cut);
      put(x, y, inCorner ? px(INK, 0) : px(INK));
    }
  }
  // the "T": crossbar rows 6–10 (cols 6–22), stem rows 10–24 (cols 12–16)
  const rect = (x0: number, y0: number, x1: number, y1: number, c: RGBA) => {
    for (let y = y0 * s; y < y1 * s; y++) for (let x = x0 * s; x < x1 * s; x++) put(x, y, c);
  };
  rect(6, 6, 23, 11, px(GOLD));
  rect(12, 11, 17, 25, px(GOLD));
  return { w: W, h: H, pixels: p };
}

/** logo: transparent canvas, gold "T" mark + five audio bars. Base 160×50. */
function logoPixels(s: number): { w: number; h: number; pixels: Buffer } {
  const W = 160 * s;
  const H = 50 * s;
  const p = Buffer.alloc(W * H * 4); // fully transparent
  const put = (x: number, y: number, c: RGBA) => {
    const i = (y * W + x) * 4;
    p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2]; p[i + 3] = c[3];
  };
  const rect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0 * s; y < y1 * s; y++) for (let x = x0 * s; x < x1 * s; x++) put(x, y, px(GOLD));
  };
  // "T" monogram
  rect(4, 8, 24, 14);
  rect(11, 14, 17, 42);
  // five audio bars, rising-falling like a soundwave
  rect(32, 24, 37, 38);
  rect(41, 16, 46, 38);
  rect(50, 10, 55, 38);
  rect(59, 18, 64, 38);
  rect(68, 26, 73, 38);
  return { w: W, h: H, pixels: p };
}

/* ---------------- emit ---------------- */

mkdirSync(OUT, { recursive: true });
const files: [string, ReturnType<typeof iconPixels | typeof logoPixels>][] = [
  ["icon.png", iconPixels(1)],
  ["icon@2x.png", iconPixels(2)],
  ["logo.png", logoPixels(1)],
  ["logo@2x.png", logoPixels(2)],
];
for (const [name, img] of files) {
  const bytes = png(img.w, img.h, img.pixels);
  writeFileSync(join(OUT, name), bytes);
  console.log(`[wallet-brand] ${name} — ${img.w}×${img.h}, ${bytes.length} bytes`);
}
console.log(`[wallet-brand] wrote 4 files to ${OUT} — deterministic, regenerate-and-compare reproducible`);
