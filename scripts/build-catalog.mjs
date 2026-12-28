// Turns Composio's public OAuth directory into content/catalog.json.
// Run `pnpm catalog` to refresh it.
import { writeFile } from "node:fs/promises";

const SOURCE = "https://docs.composio.dev/toolkits/managed-auth";
const text = await (await fetch(`${SOURCE}.md`)).text();
let managed = null;
const apps = [];
for (const line of text.split("\n")) {
  if (line.startsWith("## Composio-managed OAuth available")) managed = true;
  else if (line.startsWith("## Bring your own OAuth app")) managed = false;
  const row = line.match(/^\| \[(.+?)\]\(\/toolkits\/(.+?)\.md\) \| `(.+?)`/);
  if (row && managed !== null) apps.push({ name: row[1], id: row[2], managed });
}
if (apps.length < 500) throw new Error(`Only ${apps.length} apps parsed; the page format may have changed`);
const readOn = new Date().toISOString().slice(0, 10);
await writeFile("content/catalog.json", JSON.stringify({ source: SOURCE, readOn, apps }));
console.log(`${apps.length} apps, ${apps.filter((a) => a.managed).length} managed`);
