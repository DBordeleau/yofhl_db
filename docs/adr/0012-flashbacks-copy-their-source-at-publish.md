---
status: accepted
---

# Flashbacks copy their source's snapshots at Publish

A flashback's monitor cuts show the past week's graphic as it aired. When an episode is published, each past episode its flashbacks copy lines from is found by season and week, and that episode's whole team snapshot and player snapshot are copied onto the new episode as a flashback snapshot, keyed by the week. A flashback to the pilot copies the pilot's bundled player and team files. The viewer never looks up another episode: flashback cuts resolve against their flashback snapshot, and every other cut against the episode's own snapshots.

Most of a cut is already frozen in the script, because matchup, standings, list, compare, split and wire numbers are written into it. Only team identity and player card data come from snapshots, so the copy is small: at most about 5.5 KB a week, on a page that is cached until the next publish. It costs one query at Publish and nothing at view time, which keeps the show inside the $0 hosting budget.

## Considered Options

- **Look up the past episode at view time**: a database read on every cache miss, and a later edit or unpublish of the past episode would change a flashback that already aired.
- **Inline frozen values in the script**: the production skills would hand-write team names, logos, colours and player stats into every copied cue.
- **Resolve against the current episode's snapshots**: no lookup, and right within a season because the stats season holds still, but a renamed team shows its new name, and flashbacks across seasons or to the pilot would have to show static.
- **Copy only the rows the cuts use**: saves 2 to 5 KB a week, at the cost of code that works out what each cut needs.
- **Keep the monitor static for the whole flashback**: what #209 shipped.

## Consequences

- No two published episodes share a season and week, enforced by a unique index, so the lookup has one answer. Zero matches block Publish.
- A cut whose data the past week lacks, as when that episode has no team snapshot, shows static on its own, and Publish lists it in a notice that doesn't block.
- Flashback team cues are checked against the flashback snapshot, not the live studio team list.
- The pilot stays bundled rather than becoming a row: its front matter shares season 2027 week 1 with the first recap, and the bundle guarantees `/coachs-corner` always has a show.
- The monitor shows static on entering a flashback until its first copied cut. The production skills copy the cut that was on screen when the copied lines start if the monitor should match.
