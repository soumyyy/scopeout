import Link from "next/link";

export default function NotFound() {
  return (
    <div className="ask">
      <h1>This page does not exist</h1>
      <p style={{ marginBottom: "1.25rem" }}>The link may be old or mistyped. Every guide is on the home page.</p>
      <Link className="btn main" href="/">See all guides</Link>
    </div>
  );
}
