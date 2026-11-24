#!/usr/bin/env python3
"""
png-truth-fix.py — the STAGED repo-wide format truth fix (2026-11-24).

Honest finding filed by the TWA store-build lane: all 24 .png files under
public/ are JPEG bytes (the image-SDK generators wrote JPEG to .png names).
The two MANIFEST icons were fixed in place by make-pwa-icons.py (installability
reads them). This script extends the same truth to the whole art family —
transcode every mislabeled .png to a true PNG at unchanged dimensions.

STAGED, NOT RUN (a founder-visible decision, named in the lane report):
photographic art re-encoded as PNG grows the tracked tree by roughly 15-25MB
(JPEG is 3-6x denser for photos) and the platform deploy builder packages the
tracked tree (the 409MB regression lesson). Options the founder picks from:
  a) run this script — every file is what it claims, tree grows;
  b) regenerate the art family as true .jpg + update references (wider edit);
  c) keep the art as-is (browsers decode by content, everything renders).
Until the decision lands, the defect is NAMED, never silent.

Usage: python3 scripts/png-truth-fix.py [--dry-run]
"""
import hashlib
import io
import pathlib
import struct
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"


def is_png(data: bytes) -> bool:
    return data[:8] == b"\x89PNG\r\n\x1a\n"


def main() -> int:
    dry = "--dry-run" in sys.argv
    fixed, kept = [], []
    for path in sorted(PUBLIC.rglob("*.png")):
        data = path.read_bytes()
        if is_png(data):
            kept.append(path)
            continue
        img = Image.open(io.BytesIO(data))
        if img.mode != "RGBA":
            img = img.convert("RGBA")
        out = io.BytesIO()
        img.save(out, "PNG", optimize=True)
        fixed_bytes = out.getvalue()
        w, h = struct.unpack(">II", fixed_bytes[16:24])
        line = (f"{path.relative_to(ROOT)}: {len(data)}B jpeg -> true PNG "
                f"{w}x{h} {len(fixed_bytes)}B sha256={hashlib.sha256(fixed_bytes).hexdigest()[:12]}")
        print(line)
        if not dry:
            path.write_bytes(fixed_bytes)
        fixed.append(path)
    print(f"--- already-true PNGs: {len(kept)}; transcode{'d (dry-run)' if dry else 'd'}: {len(fixed)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
