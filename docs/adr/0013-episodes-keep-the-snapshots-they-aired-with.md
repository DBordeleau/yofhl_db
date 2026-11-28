---
status: accepted
---

# Episodes keep the snapshots they aired with

Once an episode is published, its team snapshot, player snapshot and flashback snapshots stay as they aired. No save clears them, including a draft save. Every publish, whether "Update published episode" or publishing an unpublished episode again, keeps what is stored and fetches only players the script newly cites and flashback weeks it newly names. Before this, every publish refetched both snapshots from live data, so fixing a typo in an old episode could change its teams and player cards after it aired.

## Considered Options

- **Refetch on every publish**: the old behaviour. Simple, but an aired episode drifts each time it's touched.
- **A "refresh snapshots" control in the editor**: nothing has needed it yet. A wrong stored row, such as a bad headshot URL, is one database edit, and only the owner publishes.

## Consequences

- Episodes updated before this change have already lost what they aired with. They are left as they are: the approved archive keeps players but no teams, so a restore would mix two points in time.
- An episode published before team snapshots existed still has none, so its next publish fetches the live list once and keeps it from then on.
- Only one published episode holds a season and week, so a flashback header always names one episode. Migration `0035_one_published_episode_per_week.sql` adds the unique index, limited to published episodes, and stops without changing anything when two published episodes already share a week. Publish turns a second one into an error naming the episode that holds the week. Drafts can still share a week.
- Publish checks team cues against the team snapshot the episode will show, stored or just fetched, and the admin editor checks against an episode's stored one. A cue for a team renamed since the episode aired uses the old name.
