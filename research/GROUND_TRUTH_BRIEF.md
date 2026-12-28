# Ground-truth research brief

Purpose: independent facts used to check guides produced by the Scopeout agent. Work only from provider pages you actually opened.

Question for each app: "I'm a developer building an AI agent. My users must connect their own <app> account through OAuth. What does it take to register an OAuth app and get it approved so ANY customer can connect?"

For each app write `research/ground-truth/<slug>.json`:

{
  "app": "", "slug": "", "checkedOn": "2026-12-28",
  "facts": [
    {
      "topic": "account_needed | app_creation | redirect_uri | scopes | test_limits | review_trigger | review_wait | review_materials | cost | security_assessment | token_lifetime | pkce | marketplace | rate_limits | recent_change | contact_route | other",
      "claim": "one plain sentence",
      "quote": "VERBATIM text copied from the page, 8-60 words",
      "url": "exact page URL",
      "official": true,
      "pageDate": "last-updated date shown on the page, or null"
    }
  ],
  "endpoints": {"authorize": "", "token": "", "developerConsole": "", "discovery": null},
  "couldNotVerify": ["what you looked for and did not find on an official page"],
  "conflicts": ["places where two official pages disagree, with both URLs"]
}

Rules
- 10 to 20 facts per app. Cover: what works immediately with no approval, exactly what triggers review, how long the provider SAYS review takes, caps before approval (users, connections, workspaces), money, and rules that changed in 2025 or 2026.
- Quotes must be exact. Re-open the page and check each one. If you cannot find an exact quote, put the point in couldNotVerify instead.
- Never state a wait time unless a page states it. Never fill gaps from memory.
- Prefer official docs. Third-party pages: "official": false.
- Do not sign in anywhere, create accounts, submit forms or contact anyone.
- Use `tinyfish search query "<q>" --include-domains <d>` and `tinyfish fetch content get <url>` if your own web tools fail. Search limit is 30 per minute, shared: stay under 12 per minute.
- Write only your assigned JSON files. Validate them with `jq`.
