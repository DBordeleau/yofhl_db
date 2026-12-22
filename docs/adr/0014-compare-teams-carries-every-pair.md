---
status: accepted
---

# Compare teams carries every pair

`/compare/teams` is one cached page that sends every pair's games and trades in a compact form, although it shows one pair at a time. Changing teams is the point of the page, and it stays instant with nothing to load or fail. In the old format the same history made the page about 98 KB compressed. Compact, the history is about 28 KB and the page about 40 KB. Sizes are local Brotli estimates from December 2026.

## Considered Options

- **Fetch one pair at a time**: the page would be about 14 KB, but every team change would wait on a request, and the page would need a new API route with loading and error states.
- **One cached page for each pair**: needs no API route, and a shared link would open on its pair. Every team change would still be a page request, the first visit to each of the 91 pairs after a season sync would wait for a render, and every existing link would need a redirect.

## Consequences

- A visitor who never changes teams downloads about 27 KB they don't use. The history should grow by roughly 3 to 4 KB a season. Reopen this if the page needs something much larger, such as player stats for each game.
- The cached HTML can't know which pair or stage a link names. A link that names either shows a placeholder in the page's shape until its head-to-head is drawn, and a plain visit gets the default pair immediately.
- Links to the page don't prefetch until a visitor points at, focuses or touches them. Otherwise the header link would add the history to visits on every other page.
