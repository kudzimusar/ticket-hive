"use client";

/**
 * TicketHive theme provider — the three-way theme system (founder
 * directive, 2026-11-25): System / Light / Dark.
 *
 *   Light  — the corporate business theme (white, warm neutrals, deep gold):
 *            the default, because the interface sells to promoters and
 *            enterprises first.
 *   Dark   — the original launch palette, kept verbatim (`.dark` in
 *            globals.css).
 *   System — follows the OS preference.
 *
 * class strategy on <html> so every `.dark`-scoped token (shadcn + the
 * th-* palette) flips together with zero re-render.
 */

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

export function ThemeProvider(props: ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props} />;
}
