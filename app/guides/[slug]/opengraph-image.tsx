import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getGuide } from "@/lib/guides";
import { answer, targetFor, totalFor } from "@/lib/time";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "How long it takes to get this OAuth app approved";

/** The road sign, as a card for shared links. */
export default async function Card({ params }: { params: Promise<{ slug: string }> }) {
  const guide = await getGuide((await params).slug);
  const route = guide?.draft.routes[0];
  const a = guide && route ? answer(totalFor(guide.draft, route, targetFor(route, "customers"))) : { main: "No guide yet", sub: "" };
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#00664a", color: "#fff", padding: 22, fontFamily: "Overpass" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", border: "8px solid #fff", borderRadius: 36, padding: "48px 60px 40px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 76, letterSpacing: "-0.03em" }}>{(guide?.app.name ?? "Scopeout").slice(0, 26)}</div>
            <div style={{ fontSize: 34, color: "#d5eae2" }}>Until any customer can connect</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: a.main.length > 18 ? 88 : 124, letterSpacing: "-0.04em", lineHeight: 1 }}>{a.main}</div>
            <div style={{ fontSize: 38, color: "#d5eae2", marginTop: 14 }}>{a.sub}</div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Overpass", data: await readFile(path.join(process.cwd(), "assets/Overpass-ExtraBold.ttf")), weight: 800 }] },
  );
}
