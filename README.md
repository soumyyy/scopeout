# Scopeout

How long until your users can connect it?

**Try it: https://scopeout-two.vercel.app**

If you build AI agents, your users have to connect their own Gmail, Slack or QuickBooks. That means registering an OAuth app with each provider, and often waiting for approval. Scopeout tells you what that takes for a given app: the work, the waiting, what a coding agent can do for you, and where you have to take over.

Six guides are ready to read. Type any other app and agents research it while you watch, usually in three to four minutes.

## Run it

You need Node 22 or later, and pnpm.

```sh
pnpm install
cp .env.example .env.local   # add GEMINI_API_KEY and TINYFISH_API_KEY to research new apps
pnpm dev
```

The library works with no keys and no database. Without `DATABASE_URL`, new guides are kept in an embedded Postgres in `.data/`.

```sh
pnpm test         # rules that code enforces
pnpm test:e2e     # the whole site in Chrome, with a stand-in for the AI
pnpm generate Notion   # write a library guide from the command line
```

## How it works

1. **A researcher agent** searches, reads the provider's pages and saves findings. Each needs an exact quote. Code looks for the quote on the page and refuses the finding if it is not there, or if the finding contains a number the quote does not.
2. **Code tests the provider.** It reads the published OAuth settings, opens the consent page, sends the token address a made-up app, and checks whether the developer console needs a sign-in. No account is used and nothing is registered.
3. **A writer agent** sees only the saved findings and test results, never a web page.
4. **A reviewer agent** compares every statement with all the quotes and corrects each field that goes too far. The guide shows those corrections.

Progress is saved as it happens, so you can close the tab and come back to the same link.

### Put it online

It runs on Vercel with any Postgres. Set `DATABASE_URL`, `GEMINI_API_KEY` and `TINYFISH_API_KEY`. Tables are created on first use. A new guide needs up to 300 seconds of function time, which the free plan allows.

## Key decisions

- **"How long?" has more than one answer.** It depends on who needs to connect (you, testers, any customer, a marketplace) and what your agent needs to do. Sending Gmail and reading Gmail are different approvals. You pick both, and the time and steps change.
- **Work and waiting are separate.** Two hours of work and six weeks of waiting is a different plan from six weeks of work. A wait with no published length is shown as unknown, never as zero.
- **Being able to connect is not the same as being allowed to.** Slack lets any workspace install an unlisted app, but its terms keep that for pilots. The agents are told to look for this.
- **Code decides the trust labels.** "Provider says" needs a quote on the provider's own site. The model cannot award it.
- **The agent that reads the web does not write the guide.** This limits what text planted in a page can do.
- **Guides are for agents too.** Add `.md` to any guide address, use `/api/guides/<app>`, or copy the brief for your coding agent.
- **It says when you can launch before approval.** If Composio already runs an OAuth app for the provider, the guide says so.

## What we checked, and what it changed

The six library guides were checked twice by a model from another company, against the providers' live pages and against facts gathered separately before any guide existed (`research/ground-truth`).

**First check, 84 points: 47 right, 37 to fix.** The mistakes had causes, so the fixes went into the agents rather than the guides:

| What went wrong | What changed |
|---|---|
| Gmail and LinkedIn mixed permissions with very different approvals into one answer | Guides now have routes, such as "Only send mail" and "Read and manage mail" |
| A finding quoted one fact and slipped in a second one with no quote | Numbers in a finding must be in its quotes, and up to three quotes can be given |
| Slack's unlisted apps were called ready for any customer | The agents must look for limits on commercial use |
| Google's help page offered a free security assessment that its assessor had ended | The agents read the assessor's own page too |
| Review estimates were shown as deadlines | The site says a time covers one round, and shows "about" and "up to" differently |
| Corrections fixed a sentence but left its title or wait unchanged | The reviewer corrects every field an error touches |

**Second check, on new versions of all six, 69 points: 41 right, 20 incomplete, 7 wrong, 1 not settled.** The routes held up. Most of what remained was a condition or a step left out, such as having to publish Google branding before asking for scope review. Those are now corrected in the library, with the new quotes looked up on the live pages by code. The open one is whether Linear requires agents to be in its directory: two of its own pages point different ways.

What this means for a guide made live: its quotes are real, but it can still miss a condition. The site says so on every guide that has not had this check. The full record is on the "How we check" page and in `research/audit`.

**Apps tried live with nothing prepared.** Notion, TikTok, HubSpot, Zoho, Figma, WhatsApp, Mercury, Calendly and Airtable (typed as "Airtabel") each finished in two and a half to a little over four minutes on a laptop. Dropbox took just over three on the live site. "Hacker News" ended with a note that it has no OAuth apps, and a made-up name ended as not found. We read these for sense but did not audit them.

## Limitations

- We did not sign in to any provider, register an app or go through a review. Steps behind a sign-in come from documentation.
- Work times are estimates. Waits are the provider's own figures where they exist, for one round of review.
- An exact quote proves the provider wrote it, not that it is still true. Providers leave old help pages up.
- "The provider's own site" is judged by domain, which the researcher names. A provider that hosts documents elsewhere can be labelled an outside source.
- Some documentation needs a sign-in or blocks automated reading. The guide lists what it could not confirm.
- Search and pages that need a browser go through TinyFish, with r.jina.ai as a second try for pages. Gemini's built-in Google Search would have saved a key, but its terms do not allow using its links to pick pages to read.
- New guides cost money, so there is a limit per visitor and per day.

## Where things are

| Path | What it does |
|---|---|
| `lib/agent/` | The three agents, and the one file that knows about Gemini |
| `lib/quote.ts`, `lib/checks.ts` | The quote check and the live provider tests |
| `lib/net.ts` | Requests to public https addresses only |
| `lib/runs.ts` | The run from start to finish, with limits, time budget and recovery |
| `content/guides/` | Library guides, as written by the agents and then corrected |
| `research/` | Facts gathered separately, and the check of the guides against them |
