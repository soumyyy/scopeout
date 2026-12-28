// Writes library guides with the same agents the live site uses.
// pnpm generate Slack Gmail https://linear.app
import { writeFileSync } from "node:fs";
import { getRun, runPipeline, startRun } from "../lib/runs";

process.env.RUNS_PER_HOUR_PER_VISITOR = "1000";
process.env.RUNS_PER_DAY = "1000";

for (const input of process.argv.slice(2)) {
  const run = await startRun(input, { visitor: "script", again: true });
  if (!("run" in run)) continue;
  let seen = 0;
  const follow = setInterval(async () => {
    const view = await getRun(run.run, seen);
    for (const e of view?.events ?? []) {
      seen = e.seq;
      console.log(`  ${e.at.slice(11, 19)} ${input} ${e.type} ${JSON.stringify(e.data).slice(0, e.type === "rejected" ? 900 : 170)}`);
    }
  }, 2000);
  const guide = await runPipeline(run.run, input, true);
  clearInterval(follow);
  if (!guide) {
    console.error(`${input}: failed. ${JSON.stringify((await getRun(run.run))?.problem)}`);
    process.exitCode = 1;
    continue;
  }
  writeFileSync(`content/guides/${guide.app.slug}.json`, `${JSON.stringify(guide, null, 1)}\n`);
  console.log(`${guide.app.slug}: ${guide.seconds}s, ${guide.evidence.length} evidence, ${guide.corrections.length} corrections`);
}
process.exit();
