import { SearchBox } from "@/components/search-box";
import { listGuides } from "@/lib/guides";

export default async function NoGuide() {
  const ready = (await listGuides()).map((g) => ({ slug: g.app.slug, name: g.app.name }));
  return (
    <div className="ask">
      <h1>No guide for that app yet</h1>
      <SearchBox ready={ready} label="App name or website" />
    </div>
  );
}
