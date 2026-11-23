#!/usr/bin/env python3
"""TicketHive theme conversion (2026-11-25).

Maps every plain structural hex class to the semantic th-* utilities.
Rules:
  - plain hexes only (lookahead blocks /opacity variants and gradient stops
    are handled separately/literally)
  - photo scrims, tinted chips, gradient stops and on-fill text keep their
    literal hexes on purpose (theme-independent treatments)
"""
import re
from pathlib import Path

MAP = {
    r"border-\[#3A2E1E\]": "border-th-line",
    r"divide-\[#3A2E1E\]": "divide-th-line",
    r"text-\[#8A7A5C\]": "text-th-faint",
    r"text-\[#FAF5EC\]": "text-th-ink",
    r"text-\[#F6C453\]": "text-th-gold",
    r"text-\[#C9B896\]": "text-th-soft",
    r"bg-\[#2A2117\]": "bg-th-surface",
    r"bg-\[#221A12\]": "bg-th-bg",
    r"text-\[#6E6148\]": "text-th-ghost",
    r"text-\[#2E9C83\]": "text-th-ok",
    r"text-\[#221A12\]": "text-th-on-gold",
    r"bg-\[#F6C453\]": "bg-th-gold-fill",
    r"text-\[#E8505A\]": "text-th-danger",
    r"text-\[#C9A96A\]": "text-th-eyebrow",
    r"text-\[#F0A8AC\]": "text-th-danger-soft",
    r"text-\[#A89878\]": "text-th-muted",
    r"bg-\[#E8821E\]": "bg-th-warn-fill",
    r"text-\[#E8821E\]": "text-th-warn",
    r"bg-\[#1A140D\]": "bg-th-deep",
    r"border-\[#F6C453\]": "border-th-gold-fill",
    r"ring-\[#F6C453\]": "ring-th-gold-fill",
    r"bg-\[#3A2E1E\]": "bg-th-pill",
    r"bg-\[#241B12\]": "bg-th-sunken",
    r"bg-\[#FFD97A\]": "bg-th-gold-strong",
    r"border-\[#E8821E\]": "border-th-warn",
    r"border-\[#2E9C83\]": "border-th-ok",
    r"bg-\[#2E9C83\]": "bg-th-ok-fill",
    r"text-\[#8FBFAC\]": "text-th-ok-soft",
    r"text-\[#F2C48D\]": "text-th-warn-soft",
}

FILES = [
    "src/components/app-shell.tsx",
    "src/components/brand/logo.tsx",
    "src/components/channels/channels-console.tsx",
    "src/components/fan/fan-journey.tsx",
    "src/components/fan/feedback-widget.tsx",
    "src/components/fan/group-checkout.tsx",
    "src/components/fan/home-page.tsx",
    "src/components/fan/passes-view.tsx",
    "src/components/ops/gate-console.tsx",
    "src/components/ops/track-a-console.tsx",
    "src/components/promoter/promoter-console.tsx",
    "src/components/promoter/s7-promoter-ops.tsx",
    "src/components/promoter/s8-pos-payout.tsx",
    "src/components/resale/resale-market.tsx",
]

total = 0
for rel in FILES:
    p = Path(rel)
    s = p.read_text()
    n = 0
    for pat, rep in MAP.items():
        s, k = re.subn(pat + r"(?![/\d])", rep, s)
        n += k
    p.write_text(s)
    total += n
    print(f"{n:5d}  {rel}")
print(f"{total:5d}  TOTAL replacements")
