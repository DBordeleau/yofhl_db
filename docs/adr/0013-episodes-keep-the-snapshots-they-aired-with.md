---
status: accepted
---

# Episodes keep the snapshots they aired with

A Coach's Corner episode keeps the team snapshot and player snapshot it aired with. No save clears them, and every publish fetches only what is missing. Before this, every publish refetched both from live data and a draft save cleared them, so fixing a typo in an old episode could change its team names, logos and player card stats after it aired. A flashback that copies from such an episode, as ADR 0012 has flashbacks do, would then copy data that never aired.

Every save follows one rule: a draft save, first Publish, **Update published episode**, and publishing an unpublished episode again.

1. **Stored rows stay as they are.** A draft save writes neither snapshot, so a row that has them keeps them.
2. **A publish fetches only the players the stored rows don't resolve.** It looks them up at the episode's stats season and adds them after the stored rows. Rows for players the script no longer cites stay.
3. **A publish fetches the team snapshot only when none is stored.** It takes the live studio team list, and the publish after that keeps it. Publish checks team cues against the team snapshot the episode will show, stored or just fetched.
4. **Only one published episode holds a season and week.** A flashback header names a season and week, so it always names one episode. Publish turns a second one into an error naming the episode that holds the week, as it does for a duplicate slug. Drafts can still share a week, so a replacement can be drafted before the original is unpublished.

There is no control to refresh a stored snapshot. A wrong row is fixed with a database edit.

## Considered Options

- **Refetch on every publish, as before**: an edit to an aired episode changes what it shows, and a flashback that copies from it copies the edit's data.
- **Refetch on Update but keep on a draft save**: Update is the usual way to fix an aired episode, so it would keep the drift this decision removes.
- **A button to refresh a stored snapshot**: no producer has asked for one, and a refresh is the drift this decision removes. A database edit covers the rare wrong row.
- **Restore the as-aired snapshots of episodes already updated since they aired**: the approved archive keeps players but no teams, so a restore would mix two points in time.

## Consequences

- An episode published before team snapshots existed takes the live studio team list once, on its next publish, and keeps it after that.
- Migration `0035_one_published_episode_per_week.sql` adds the unique index on season and week, limited to published episodes. It stops without changing anything when two published episodes already share a week, and names them. Unpublish one or fix its week by hand first.
- The admin editor checks team cues against the episode's stored team snapshot when it has one, so the editor and Publish agree on a renamed team.
- A player's stats corrected after an episode aired stay uncorrected in that episode.
