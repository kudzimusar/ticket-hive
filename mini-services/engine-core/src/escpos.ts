/**
 * TicketHive S8 — ESC/POS thermal receipt encoder (Phase 1 plan view 9:
 * "POS + ESC/POS"). Pure TypeScript, byte-exact Epson ESC/POS: this is the
 * same command stream a thermal receipt printer at the box office receives
 * over USB/BT — init, justification, emphasis, double-size, Code128 barcode
 * with HRI, feed + partial cut. Deterministic for a given sale: the same
 * pos_sales row always regenerates the identical byte stream (sha256 pinned
 * at sale time; GET /api/pos/receipt/:id re-derives and must match).
 *
 * Command reference (Epson ESC/POS):
 *   ESC @      1B 40        initialize
 *   ESC t n    1B 74 00     codepage CP437
 *   ESC a n    1B 61 n      justification (0 left · 1 center · 2 right)
 *   ESC E n    1B 45 n      emphasis (bold) on/off
 *   GS  ! n    1D 21 n      character size (n = height*16 + width; 0x11 double)
 *   GS  H n    1D 48 n      barcode HRI position (1 above)
 *   GS  f n    1D 66 n      barcode HRI font (A)
 *   GS  h n    1D 68 n      barcode height (dots)
 *   GS  w n    1D 77 n      barcode module width
 *   GS  k m..  1D 6B 49 ..  barcode, function A: m=73 CODE128, length-prefixed
 *                            data must start with the code-set selector {B
 *   ESC d n    1B 64 n      print + feed n lines
 *   GS  V m n  1D 56 42 n   partial cut with n-dot feed
 */
import { createHash } from "node:crypto";

/** 80 mm paper ≈ 42 monospaced columns (58 mm would be 32). */
export const RECEIPT_COLS = 42;

export interface ReceiptInput {
  brand: string;
  venue: string;
  eventTitle: string;
  cityLine: string;
  receiptId: string;
  lane: string;
  operator: string;
  atIso: string;
  items: { qty: number; name: string; amountMinor: number }[];
  totalMinor: number;
  ccy: string;
  tender: { kind: "CASH" | "CARD"; tenderedMinor?: number };
  floatSerial: number;
  receiptCode: string;
  /** Online sales print the live rotating pass code(s). */
  passCodes?: { code: string; label: string }[];
  mode: "ONLINE" | "OFFLINE";
}

export interface EscPosReceipt {
  bytes: Uint8Array;
  hex: string;
  sha256: string;
  len: number;
  preview: string[];
}

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

function money(minor: number, ccy: string): string {
  const symbol = ccy === "ZAR" ? "R" : "$";
  return `${symbol}${(minor / 100).toFixed(2)}`;
}

function twoSidedRow(left: string, right: string): string {
  const space = RECEIPT_COLS - cut(left, RECEIPT_COLS - 1).length - cut(right, RECEIPT_COLS).length;
  if (space < 1) return cut(`${left} ${right}`, RECEIPT_COLS);
  return `${left}${" ".repeat(space)}${right}`;
}

class ByteWriter {
  private out: number[] = [];
  private preview: string[] = [];
  raw(...bytes: number[]): this {
    this.out.push(...bytes);
    return this;
  }
  /** ASCII text (CP437 subset); preview mirrors the visual line. */
  line(text: string, previewText?: string): this {
    for (const ch of text) this.out.push(ch.charCodeAt(0) & 0xff);
    this.raw(0x0a);
    this.preview.push(previewText ?? text);
    return this;
  }
  blank(): this {
    this.raw(0x0a);
    this.preview.push("");
    return this;
  }
  /** A non-printed control sequence with a preview annotation (barcodes, cuts). */
  note(s: string): this {
    this.preview.push(s);
    return this;
  }
  build(): { bytes: Uint8Array; preview: string[] } {
    return { bytes: Uint8Array.from(this.out), preview: this.preview };
  }
}

/** Encode one complete ESC/POS receipt. Deterministic for a given input. */
export function escposReceipt(input: ReceiptInput): EscPosReceipt {
  const w = new ByteWriter();

  // init + codepage
  w.raw(0x1b, 0x40).raw(0x1b, 0x74, 0x00);

  // header — centered, brand double-size + bold, venue/event below
  w.raw(0x1b, 0x61, 0x01); // center
  w.raw(0x1d, 0x21, 0x11).raw(0x1b, 0x45, 0x01); // double size + bold
  w.line(cut(input.brand.toUpperCase(), RECEIPT_COLS / 2));
  w.raw(0x1d, 0x21, 0x00).raw(0x1b, 0x45, 0x00); // normal
  w.line(cut(input.venue, RECEIPT_COLS));
  w.line(cut(input.eventTitle, RECEIPT_COLS));
  w.line(cut(input.cityLine, RECEIPT_COLS));

  // separator
  w.raw(0x1b, 0x61, 0x00); // left
  w.line("-".repeat(RECEIPT_COLS));

  // meta block
  const at = new Date(input.atIso);
  const dateStr = at.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  w.line(twoSidedRow(`RECEIPT ${input.receiptId}`, `LANE ${input.lane}`));
  w.line(twoSidesOperator(dateStr, `OP ${input.operator}`));

  w.line("-".repeat(RECEIPT_COLS));

  // items
  for (const it of input.items) {
    const label = `${it.qty} x ${it.name}`;
    w.line(twoSidedRow(cut(label, RECEIPT_COLS - 12), money(it.amountMinor, input.ccy)));
  }
  w.line("-".repeat(RECEIPT_COLS));

  // total — bold
  w.raw(0x1b, 0x45, 0x01);
  w.line(twoSidedRow("TOTAL", money(input.totalMinor, input.ccy)));
  w.raw(0x1b, 0x45, 0x00);

  // tender / change
  if (input.tender.kind === "CASH" && input.tender.tenderedMinor !== undefined) {
    w.line(twoSidedRow("TENDER CASH", money(input.tender.tenderedMinor, input.ccy)));
    w.line(twoSidedRow("CHANGE", money(input.tender.tenderedMinor - input.totalMinor, input.ccy)));
  } else {
    w.line(twoSidedRow("TENDER CARD", money(input.totalMinor, input.ccy)));
  }

  w.line("-".repeat(RECEIPT_COLS));

  // serialized float + anti-forgery receipt code
  w.line(twoSidedRow(`FLOAT #${input.floatSerial}`, `CODE ${input.receiptCode}`));
  w.line(input.mode === "ONLINE" ? "BOX OFFICE SALE — PAID" : "CASH SALE — SERIALIZED FLOAT RECEIPT");

  // pass codes (online sale): the rotating codes the gate will verify
  if (input.passCodes?.length) {
    w.blank();
    w.raw(0x1b, 0x61, 0x01);
    w.line("GATE PASS CODES (ROTATE 30s)");
    for (const p of input.passCodes) w.line(cut(`${p.label}: ${p.code}`, RECEIPT_COLS));
  }

  // Code128 barcode of the receipt id — GS k function A, code set B
  w.blank();
  w.raw(0x1b, 0x61, 0x01);
  const data = `POSSHR${input.receiptId}`.replace(/[^ -~]/g, "");
  const barcode = `{B${data}`; // {B = CODE128 code-set B selector
  w.raw(0x1d, 0x48, 0x01); // HRI above
  w.raw(0x1d, 0x66, 0x00); // HRI font A
  w.raw(0x1d, 0x68, 0x50); // height 80 dots
  w.raw(0x1d, 0x77, 0x02); // module width 2
  w.raw(0x1d, 0x6b, 0x49, barcode.length);
  for (const ch of barcode) w.raw(ch.charCodeAt(0) & 0xff);
  w.note(`[CODE128 ${data}]`);

  // footer
  w.blank();
  w.line("Present this receipt at the gate");
  w.line("Powered by TicketHive — tickethive.africa");

  // feed + partial cut
  w.raw(0x1b, 0x64, 0x03); // feed 3 lines
  w.raw(0x1d, 0x56, 0x42, 0x03); // partial cut
  w.note("[FEED 3 · PARTIAL CUT]");

  const { bytes, preview } = w.build();
  const hex = Buffer.from(bytes).toString("hex");
  return {
    bytes,
    hex,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    len: bytes.length,
    preview,
  };
}

function twoSidesOperator(left: string, right: string): string {
  return twoSidedRow(left, right);
}
