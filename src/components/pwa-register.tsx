"use client";

import { useEffect } from "react";

/** Registers the service worker so the PWA is installable from day one
 * (master plan view 12, Rule R4: no app-store dependency at launch). */
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* offline shell is best-effort in the sandbox preview */
      });
    }
  }, []);
  return null;
}
