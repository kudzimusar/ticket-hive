"use client";

/**
 * Theme toggle — System / Light / Dark (founder directive, 2026-11-25).
 * A quiet corporate control in the header: shows the active mode's icon,
 * opens a labelled dropdown with all three. Hydration-safe (renders a
 * static placeholder until mounted, per next-themes guidance).
 */

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Check, Monitor, Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const OPTIONS = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const;

/* effect-free "is client" probe: server snapshot false, client snapshot
 * true — hydration-safe without setState-in-effect (lint rule) */
const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(emptySubscribe, () => true, () => false);
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useIsClient();

  const active = mounted ? (OPTIONS.find((o) => o.value === theme) ?? OPTIONS[0]) : null;
  const ActiveIcon = active?.icon ?? Sun;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Theme: ${active?.label ?? "system"}. Change theme`}
          className="shrink-0 h-9 w-9 rounded-full text-th-muted hover:text-th-ink hover:bg-th-surface"
        >
          <ActiveIcon className="h-4.5 w-4.5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        {OPTIONS.map((o) => (
          <DropdownMenuItem
            key={o.value}
            onClick={() => setTheme(o.value)}
            className="gap-2 text-sm"
            aria-checked={mounted && theme === o.value}
          >
            <o.icon className="h-4 w-4 text-th-muted" aria-hidden />
            {o.label}
            {mounted && theme === o.value && <Check className="ml-auto h-4 w-4 text-th-gold" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
