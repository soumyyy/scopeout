"use client";

import { useState } from "react";

export function Copy({ text, label, className = "btn" }: { text: string | (() => string | Promise<string>); label: string; className?: string }) {
  const [state, setState] = useState<"" | "Copied" | "Could not copy">("");
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(typeof text === "string" ? text : await text());
          setState("Copied");
        } catch {
          setState("Could not copy");
        }
        setTimeout(() => setState(""), 2000);
      }}
    >
      <span aria-live="polite">{state || label}</span>
    </button>
  );
}
