"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="ask">
      <h1>This page did not load</h1>
      <p style={{ marginBottom: "1.25rem" }}>Something failed on our side. Loading it again usually works.</p>
      <button type="button" className="btn main" onClick={reset}>Load again</button>
    </div>
  );
}
