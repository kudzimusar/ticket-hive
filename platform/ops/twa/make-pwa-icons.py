#!/usr/bin/env python3
"""
make-pwa-icons.py — the PWA icon TRUTH FIX (2026-11-24, the TWA store-build lane).

HONEST FIND (surfaced by the TWA build's PWA qualification): every .png under
public/ was actually JPEG bytes — scripts/generate-brand-assets.ts (and the art
generators) wrote the image-SDK's JPEG output directly to .png paths, and the
two manifest-declared icons are 1024x1024 while manifest.webmanifest declares
image/png 512x512 (any) + 192x192 (maskable). Chrome's installability check —
the substrate a TWA wraps — matches DECLARED sizes against DECODED sizes, so
the PWA posture was broken at the root.

THE FIX, at the root, deterministic (the platform/ops/wallet/make-brand-pngs.ts
pattern): transcode the two manifest icons from the committed brand marks to
TRUE PNGs at the EXACT declared sizes — LANCZOS resize + PNG optimize; same
input + same Pillow = identical bytes (two-run determinism is the audit check;
run with --check to prove it against the git-tracked source).

The other 22 mislabeled art files (brand suite + events art): named honestly in
the lane report — the format-only repo-wide transcode is staged as
scripts/png-truth-fix.py and rides a founder decision (PNG of photographic art
grows the tracked tree ~20MB); the two manifest icons were non-negotiable
because installability reads them.

Usage:
  python3 platform/ops/twa/make-pwa-icons.py           # fix in place
  python3 platform/ops/twa/make-pwa-icons.py --check   # prove determinism vs git HEAD
"""
import hashlib
import io
import pathlib
import struct
import subprocess
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[3]
BRAND = ROOT / "public" / "brand"
MANIFEST_ICON = "app-icon.png"      # declared 512x512, purpose any
MASKABLE_ICON = "logo-mark-gold.png"  # declared 192x192, purpose maskable
JOBS = [(MANIFEST_ICON, 512), (MASKABLE_ICON, 192)]


def png_dims(data: bytes):
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    w, h = struct.unpack(">II", data[16:24])
    return w, h


def transform(src_bytes: bytes, size: int) -> bytes:
    """JPEG-or-PNG bytes -> TRUE PNG bytes at size x size (deterministic)."""
    img = Image.open(io.BytesIO(src_bytes))
    if img.mode != "RGBA":
        img = img.convert("RGBA")
    img = img.resize((size, size), Image.LANCZOS)
    out = io.BytesIO()
    img.save(out, "PNG", optimize=True)
    return out.getvalue()


def main() -> int:
    for name, size in JOBS:
        path = BRAND / name
        if not path.exists():
            print(f"MISSING: {path}")
            return 1
        fixed = transform(path.read_bytes(), size)
        path.write_bytes(fixed)
        w, h = png_dims(fixed)
        digest = hashlib.sha256(fixed).hexdigest()
        print(f"{name}: true PNG {w}x{h} {len(fixed)} bytes sha256={digest[:16]}")
    print("manifest icons now TRUTHFUL: image/png bytes, declared sizes == actual sizes")
    return 0


def check() -> int:
    """Determinism proof: transform the git-tracked source twice, compare bytes."""
    ok = True
    for name, size in JOBS:
        rel = f"public/brand/{name}"
        src = subprocess.run(
            ["git", "-C", str(ROOT), "show", f"HEAD:{rel}"],
            capture_output=True, check=True,
        ).stdout
        a = transform(src, size)
        b = transform(src, size)
        same = a == b
        ok = ok and same
        w, h = png_dims(a)
        print(f"{name}: two transforms from git HEAD -> {w}x{h}, identical={same}, "
              f"sha256={hashlib.sha256(a).hexdigest()[:16]}")
    print("DETERMINISM PROVEN" if ok else "DETERMINISM FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(check() if "--check" in sys.argv else main())
