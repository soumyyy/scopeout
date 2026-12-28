"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Starts a guide, or opens the one that already exists. */
export function useStart() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start(app: string, again = false, slug?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app, again, slug }),
      });
      const body = (await res.json()) as { guide?: string; run?: string; error?: string };
      if (body.guide) router.push(`/guides/${body.guide}`);
      else if (body.run) router.push(`/runs/${body.run}`);
      else {
        setError(body.error ?? "Could not start. Try again in a moment.");
        setBusy(false);
      }
    } catch {
      setError("No connection. Check your internet and try again.");
      setBusy(false);
    }
  }
  return { start, busy, error, setError };
}
