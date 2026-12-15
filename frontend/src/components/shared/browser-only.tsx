"use client";

import { Suspense, use } from "react";
import { browser } from "react-dom";

function Gate({ reason, children }: { reason: string; children: React.ReactNode }) {
  use(browser(reason));
  return <>{children}</>;
}

/**
 * Renders children only in the browser. The authenticated app depends on the user's session,
 * the local date and localStorage, none of which can be baked into a prerendered shell.
 */
export function BrowserOnly({ fallback, reason, children }: { fallback: React.ReactNode; reason: string; children: React.ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <Gate reason={reason}>{children}</Gate>
    </Suspense>
  );
}
