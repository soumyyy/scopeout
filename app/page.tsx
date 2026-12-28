import { Board } from "@/components/board";
import { SearchBox } from "@/components/search-box";
import { catalog } from "@/lib/catalog";
import { listGuides } from "@/lib/guides";

export const dynamic = "force-dynamic";

export default async function Home() {
  const guides = await listGuides();
  const managed = catalog.apps.filter((a) => a.managed).length;
  return (
    <>
      <div className="ask">
        <h1>How long until your users can connect it?</h1>
        <SearchBox ready={guides.map((g) => ({ slug: g.app.slug, name: g.app.name }))} label="Which app do your users need to connect?" />
      </div>
      <Board apps={guides.map((g) => ({ slug: g.app.slug, name: g.app.name, routes: g.draft.routes, steps: g.draft.steps }))} />
      <div className="after-sign">
        <section>
          <h2>Why there are four answers</h2>
          <p>Connecting your own account can take minutes when opening the same app to every customer takes months. Pick who needs to connect and the times change.</p>
        </section>
        <section>
          <h2>Where the answers come from</h2>
          <p>Agents read the provider&rsquo;s own pages and test its live OAuth addresses. A statement only counts as sourced if its quote is on the page, word for word.</p>
        </section>
        <section>
          <h2>Launching before approval</h2>
          <p>Composio already runs OAuth apps for {managed} of the {catalog.apps.length.toLocaleString("en-GB")} apps in its directory. Guides say when that is an option for you.</p>
        </section>
      </div>
    </>
  );
}
