# Coach's Corner

A weekly animated segment at `/coachs-corner`: robot Don and Ron argue about the league at an intermission desk while a monitor cuts to league graphics. Episodes are plain-text screenplays written at `/admin/coachs-corner`, previewed live, and published to the database. Until an episode is published, the page plays the bundled pilot (`lib/coachs-corner/pilot.ts`).

## Writing an episode

For weekly agent production, invoke the repository skill with: **Use $produce-coachs-corner to produce Monday's recap of the previous Monday through Sunday, with a reviewed local draft ready several hours before the evening post.** Its [show bible](../assets/coachs-corner/editorial/show-bible.md), [annotated pilot](../assets/coachs-corner/editorial/annotated-pilot.md) and [production instructions](../.agents/skills/produce-coachs-corner/references/production.md) preserve the characters and explain the handoffs. The bible and the pilot notes are the single copy, shared with the Claude Code `/coachs-corner` skill, and they sit beside `voice-notes.md` and `continuity.json` in `assets/coachs-corner/editorial/`. The [recap and rehearsal guide](../.agents/skills/produce-coachs-corner/references/weekly-recap.md) covers the calendar, independent editorial pass, feedback and late revisions.

`npm run coachs:prepare -- --slug <slug>` captures fresh league facts and creates a local episode folder. Add `--period <n>` to select a scoring period and `--players "Name,Name"` for NHL birthplace and prior-season YOFHL fantasy stats. After writing graphics, run `npm run coachs:stats -- --slug <slug>` to discover every player/gap participant and freeze their archived stats without refreshing the live matchup snapshot. It uses the episode's stats season, the same one publishing uses; `--season <ending-year>` writes an explicitly older one into the script as `stats:`. `npm run coachs:check -- --slug <slug>` checks the script, assets and same-season comparisons. Open `/coachs-corner/local/<slug>` on the dev server to watch the draft, inspect review notes, and reload file edits. `/coachs-corner/local` lists local drafts. These routes are available only in local development and never publish. Use `--pilot` with prepare for an offline reference episode; it is labelled historical and contains no current facts.

For Monday recaps, add `--recap` to prepare instead of `--period`. It selects the previous Toronto Monday/Sunday week before and after Fantrax's Monday rollover. Raw API phase and timestamps stay intact; check Sunday results before calling a matchup final. A new chat starts from the producer's `handoff.md` beside the script, containing the exact source/hash, snapshot, covered dates, runtime, review notes and preview URL.

When preparing on Sunday for a Monday broadcast, add `--air-date YYYY-MM-DD` with `--recap`. This selects the recap relative to the intended air date and sets the screenplay date. It does not change live capture timestamps, the Fantrax phase, or establish that games are final.

Working files live under the ignored `local/coachs-corner/episodes/`. Accepted continuity lives in `assets/coachs-corner/editorial/continuity.json`; agents promote new recurring material only after user acceptance. Archive capture uses read-only database access from the normal `.env`/`.env.local` environment, with `DATABASE_URL_V2` preferred over `DATABASE_URL`. Player records retain archive provenance separately from birthplace evidence. Missing archive records remain unknown and require a documented fallback; exact games played are unavailable in this archive and are not estimated from rounded FP/G.

A script is a short front matter block followed by lines, stage directions and monitor cues. The pilot is the full worked example.

```text
---
title: Draft and opening matchups
week: 1
season: 2027          # the year the season ends in (optional)
stats: 2025           # the season player cards quote, if not the one before season; must be earlier (optional)
date: 2026-10-15      # air date, shown on the page (optional)
segment: 4:11         # planned length; the on-air clock goes red past it (optional)
pace: 198             # words per minute at normal delivery (optional)
lapel: poppy          # both hosts wear it all episode, outside a flashback that sets its own (optional)
---

[don: point, ron: rest]
>> off

RON: The YOFHL draft was Saturday, and we've got the opening matchups--

DON (point): Yeah. And put the thing up. [>> bars] The other thing.
  No, that's the standings. I don't want the standings. [>> off]

DON: !!THE DRAFT.!! That's what I said. Now, [>> pick 1 "Gavin McKenna"] McKenney goes first--

[don: stare, 1.9s] Don stares.
```

### Lines

`DON:` or `RON:` at the start of a line begins dialogue. Indented lines continue it, and a blank line ends it. Optional modifiers go in parentheses before the colon, in any order:

| Modifier | Example | Effect |
| --- | --- | --- |
| gesture | `(point)` | The pose for the line. The mouth opens and closes automatically as the words land. |
| delivery | `(deadpan)` | How the whole line is spoken (see below). |
| speed | `(fast)`, `(slow)`, `(150wpm)` | Speaking rate. `faster` and `slower` also work. |
| after | `(then stare)` | The pose held once the line ends. |

Without a gesture, a host talks in his resting pose, except that Don yells in `angry` and Ron delivers deadpan lines in `skeptical`. After speaking, a host keeps a gesture that has a closed-mouth version (point, thumbs) and otherwise returns to rest.

### Inside a line

| Markup | Effect |
| --- | --- |
| `!!SHOOT THE DAMN THING.!!` | Yell: big, heavy, red, shaking words. The camera punches in, the frame jolts and the other host flinches. |
| `**But Nick's played five more games!**` | Firm: bold words that stamp in. |
| `{sneak: text}` | Any delivery or speed for part of a line, for example `{mock slow: "Oh, I was busy."}` or `{warm thumbs: Good for Eric.}`. A gesture inside braces applies only to that span. |
| `[beat]`, `[pause]`, `[1.5s]`, `[300ms]` | A pause at that point. Punctuation already adds natural pauses. |
| `[thumbs]` | Switch the speaker's gesture from that word on. |
| `[ron: down]` | Make the other host react at that word. |
| `[>> stat "76th" "Tom Wilson"]` | Cut the monitor at that word. |
| `[cam: close don]`, `[sfx: horn]` | Camera and sound cues. |
| `[fx: don happy 6s]`, `[fx: don shocked 800ms]` | A steady stream of daisies and sparkles with a quiet twinkle, or a silent burst of shock lines and sweat drops. Also supports Ron. |

Straight quotes, `--` and `...` become curly quotes, em dashes and ellipses. A line that ends with `--` is cut off: the next line starts at once, and the cut-off speech plate is knocked aside.

### Numbers

Write numbers in dialogue as digits: `Won Ontario, 1910-1911.`, `30 goals`, `Three and oh` or `3-0`. The speech plate shows them exactly as written. The hosts' voice and the line's timing use the number as a broadcaster would say it, so `1910-1911` takes as long as `nineteen-ten, nineteen-eleven`. `coachs:check` counts and times it the same way. Spelled-out numbers still work and time exactly as before.

| Written | Said as |
| --- | --- |
| `30`, `311`, `10300` | In full: thirty, three hundred and eleven, ten thousand three hundred |
| `1910`, `1500`, `2026` | Four digits without a comma, in pairs like a year: nineteen-ten, fifteen hundred, twenty-twenty-six (2000 to 2009 in full) |
| `10,300` | Comma thousands in full: ten thousand three hundred |
| `311.15`, `.500` | The fraction digit by digit: three hundred and eleven point one five, point five oh oh |
| `2-0`, `2–0`, `3-2-1` | Records and scores, with a hyphen or en dash: two and oh, three, two and one |
| `1910-1911`, `2025–26` | Year ranges, with a short pause: nineteen-ten, nineteen-eleven; twenty-twenty-five, twenty-six |
| `2:39`, `2:05`, `7:00`, `0:45` | Clocks: two thirty-nine, two oh-five, seven o'clock, forty-five |
| `76th`, `21st` | Ordinals in full: seventy-sixth, twenty-first |
| `80s`, `'72`, `30%`, `+5`, `#1` | Eighties, seventy-two, thirty percent, plus five, number one |

To get a shorter broadcast reading, such as "two-thirty" for 230 or "three-eleven" for 311.15, spell it out. Round long decimals in dialogue and let the graphic carry them. Use a comma for thousands: `10 300` is two numbers, ten and three hundred.

### Deliveries

| Delivery | On screen | Body |
| --- | --- | --- |
| `normal` | Regular weight, words rise in | Bobs |
| `yell` | 1.3× size, black weight, red, shaking | Shakes |
| `sneak` | Small, condensed, grey, nearly twice as fast | Still |
| `deadpan` | Flat, appears without motion | Still |
| `firm` | Bold, stamps in | Nods |
| `mock` | True italic, words wave | Sways |
| `warm` | Gold, slightly slower | Bobs |

Aliases work too: `shout`, `whisper`, `aside`, `dry`, `sarcastic`, `stern`, `soft`.

A delivery in the line's parentheses, `DON (thumbs, warm):`, colours every word of the line that sits outside a span, continuation lines included. Put a delivery there only when the whole line is spoken that way. When Don starts warm and then points, argues or reads facts, leave the delivery out of the parentheses and wrap just the warm words: `DON (thumbs): {warm: DuPont.} [beat] Calgary boy. Defenceman.` Warm is the delivery this goes wrong with most, because a fond opener tempts a line-wide `warm` and the rest of the speech then stays gold.

### Stage directions

A line starting with `[` holds cues for the moment between lines: `[don: stare, ron: down, 1.15s] Ron looks down.` sets both poses and holds the silence for 1.15 seconds. Text after the brackets is a note for the writer; it is not shown. `[clear]` removes both speech plates. Cues placed before the first line set the opening picture.

### Gestures

| Host | Gestures |
| --- | --- |
| Don | rest, point, thumbs, angry, surprised, lean, stare, pause, tie, mic, pound-ready, pound |
| Ron | rest, skeptical, warning, surprised, down |

These are the hosts' **actions**. `lean` (Don leaning into the camera) automatically cuts to a close-up while he talks. Each action's art, its closed/open mouth pair and what it does after speaking live in `lib/coachs-corner/cast.ts`. New poses also need generated files and, for a mouth pair, a face clip; follow [Adding or replacing artwork](#adding-or-replacing-artwork).

### Don's wardrobes

Don has nine wardrobes; Ron has only `normal`. Don's original red, gold and ivory floral suit is his **normal** wardrobe, the default. Use it whenever the episode brief does not request another wardrobe. A seasonal date alone does not change the default.

| Wardrobe ID | Look | Art IDs | Gestures |
| --- | --- | --- | --- |
| `normal` | Original red, gold and ivory floral, default | Existing `don-*` IDs, such as `don-default` and `don-point` | Unprefixed `rest`, `point`, `angry`, etc. |
| `halloween-2026` | Purple with pumpkins, ghosts and bats | `don-halloween-*` | Explicit `halloween-rest`, `halloween-point`, `halloween-angry`, etc. |
| `alternate-suit-1` | Alternate suit 1, turquoise with pink and yellow paisley and a cobalt polka-dot tie | `don-alternate-1-*` | Explicit `alternate-1-rest`, `alternate-1-point`, `alternate-1-angry`, etc. |
| `alternate-suit-2` | Alternate suit 2, based on Cherry's real sky-blue daisy suit with an ivory tie | `don-alternate-2-*` | Explicit `alternate-2-rest`, `alternate-2-point`, `alternate-2-angry`, etc. |
| `alternate-suit-3` | Alternate suit 3, based on Cherry's real rainbow plaid suit with a blue dotted tie and warm-colour centre band | `don-alternate-3-*` | Explicit `alternate-3-rest`, `alternate-3-point`, `alternate-3-angry`, etc. |
| `remembrance-2026` | Remembrance Day, charcoal with scarlet poppies and a burgundy tie | `don-remembrance-*` | Explicit `remembrance-rest`, `remembrance-point`, `remembrance-angry`, etc. |
| `alternate-suit-4` | Alternate suit 4, blue-and-white checkerboard with a pale blue tie | `don-alternate-4-*` | Explicit `alternate-4-rest`, `alternate-4-point`, `alternate-4-angry`, etc. |
| `alternate-suit-5` | Alternate suit 5, red-orange and black tartan with thin white lines and an ivory dotted tie | `don-alternate-5-*` | Explicit `alternate-5-rest`, `alternate-5-point`, `alternate-5-angry`, etc. |
| `christmas-2026` | Christmas patchwork in red, evergreen, navy and ivory with a red tie | `don-christmas-*` | Explicit `christmas-rest`, `christmas-point`, `christmas-angry`, etc. |

The [Remembrance Day guide](../assets/coachs-corner/robots-v2/remembrance-2026.md) records the poppy wardrobe and its optimized-only asset policy. Its PNG masters stay local. The asset builder verifies committed AVIF hashes when a master is absent; restore the local master if an export needs regeneration.

The [asset manifest](../assets/coachs-corner/robots-v2/manifest.json) records `defaultWardrobes.don` as `normal` and labels every Don pose with its wardrobe. It is a catalog: runtime code never reads it, and `lib/coachs-corner/cast-manifest.test.ts` fails if it and cast disagree ([ADR 0002](adr/0002-cast-owns-host-art.md)). There is no episode-wide wardrobe setting or automatic calendar switch.

The owner accepted the Halloween artwork on October 18, 2026 and explicitly requested that the old suit remain the default/normal suit. This accepts the artwork and wardrobe rule; the local asset audition is not an approved episode.

The owner subsequently asked to save both new designs as Alternate suit 1 and Alternate suit 2. Retain the paisley design as 1 and the real-suit daisy design as 2. Both are nonholiday options for an occasional costume change when the brief requests one. This authorizes retaining the wardrobes; it does not publish their asset auditions as episodes.

Alternate suit 3 adapts the rainbow plaid outfit photographed on May 28, 2008. Its [guide](../assets/coachs-corner/robots-v2/alternate-suit-3.md) records the real clothing reference. It is another nonholiday option and requires explicit selection in the episode brief.

Alternate suit 5 adapts the red-orange tartan suit in the owner's November 20, 2026 reference photograph. Its [guide](../assets/coachs-corner/robots-v2/alternate-suit-5.md) links the complete pose set, generation prompts and local audition. Select it explicitly in the episode brief.

The Christmas wardrobe adapts the patchwork suit in the owner's December 21, 2026 reference photograph. Its [guide](../assets/coachs-corner/robots-v2/christmas-2026.md) records the complete pose set and generation prompts. Select `christmas-2026` explicitly in the episode brief.

Every wardrobe has Don's 12 actions, drawn as 15 poses. A gesture is an action in a wardrobe: add the wardrobe's prefix to the action, such as `halloween-point`, `alternate-1-point` or `remembrance-point`. Each wardrobe has three talking pairs with fixed-body mouth animation; with Ron's pair, the catalog has 28 mouth pairs. Lean close-ups, tie rustle and desk contact work across all wardrobes. The [Halloween guide](../assets/coachs-corner/robots-v2/halloween-2026.md), [Alternate suit 1 guide](../assets/coachs-corner/robots-v2/alternate-suit-1.md), [Alternate suit 2 guide](../assets/coachs-corner/robots-v2/alternate-suit-2.md) and [Alternate suit 3 guide](../assets/coachs-corner/robots-v2/alternate-suit-3.md) link their previews and exact generation prompts.

Set a wardrobe once, with a stage cue such as `[don: alternate-1-rest]` or a line such as `DON (alternate-1-point):`. A line or delivery span that names no gesture keeps the wardrobe Don is holding when the line starts: after `[don: remembrance-rest]`, `DON:` gives `remembrance-rest`, and `DON (yell):` or `{yell: …}` gives `remembrance-angry`. A named gesture means exactly that gesture, so an unprefixed one such as `DON (point):` puts Don back in the normal wardrobe, which is how a script returns to it. Outside the normal wardrobe, prefix every gesture you name, including inline cues, spans and `then` poses. Open-mouth expressions return to that wardrobe's rest, such as `alternate-1-rest`; closed-mouth poses hold their selected pose. The title card, opening bumper, closing card, home page studio, episode share card and episode link preview draw Don in the episode's **opening wardrobe**: the one he's in as his first line starts, from a stage cue ahead of it or the line's own gesture, even when Ron speaks first. A later change is left as a reveal.

```text
[don: halloween-rest, ron: rest]
DON (halloween-point): I dressed for the occasion.
RON: I can see that.
[don: halloween-tie, 700ms]
DON (halloween-angry, yell): It's a good suit!
[don: halloween-pound-ready, 220ms]
[don: halloween-pound, sfx: desk-pound, 480ms]
DON (halloween-rest, then halloween-stare): Anyway.
```

For Alternate suit 1, use the same pattern with `alternate-1-` throughout. Use `alternate-2-` for the daisy suit or `alternate-3-` for the plaid suit:

```text
[don: alternate-1-rest, ron: rest]
DON (alternate-1-point): A little colour never hurt anybody.
RON: The monitor just asked for sunglasses.
DON (alternate-1-thumbs, then alternate-1-stare): Good taste, that monitor.
```

#### Adding a wardrobe

Cast generates every gesture from its wardrobe list and each host's action table, so a new wardrobe is one entry in one place:

1. Draw all 15 of the host's poses in the new wardrobe and add them as `<host>-<prefix><art suffix>`, keeping each normal pose's framing, such as `don-remembrance-point-talk` for `don-point-talk`. Follow [Adding or replacing artwork](#adding-or-replacing-artwork) for the files and `npm run coachs:assets`.
2. Record the wardrobe in the asset manifest under `wardrobes`, with its `gesturePrefix`, and add its poses to `assets` and its talking pairs to `mouthPairs`. Write its asset guide beside the art.
3. Add one entry to `WARDROBES` in `lib/coachs-corner/cast.ts`: the manifest's wardrobe ID, the host, and the prefix. A prefix carries no year and must be new for that host, so a later Remembrance wardrobe picks its own.

That's all. The new wardrobe gets every action, the aliases, the editor help and error messages, mouth clips and lapel spots from the normal poses, and the art review's mouth-pair choices. `npm run test:coachs` checks it against the manifest and media files.

### Lapel poppy

`lapel: poppy` in the front matter pins a Remembrance poppy over both hosts' hearts, on the wearer's left lapel, for the whole episode, including the title card, the episode share card, the episode link preview and, while it's the latest episode, the home page studio. It works with every wardrobe and needs no gesture changes. The poppy's shapes live in `lib/coachs-corner/poppy.ts`, drawn as SVG by `components/coachs-corner/artwork.tsx`, on the share card's canvas by `lib/share/render-card.ts` and over the link preview's host art by `lib/share/episode-preview.tsx`, and placed per pose by `lapelFor` in `lib/coachs-corner/cast.ts`; it slides with Don between poses and is hidden while his hand covers that lapel in `mic`. Leave the key out once the Remembrance episodes are done. Spots are keyed by the normal pose, and every wardrobe shares them. A new action needs its own spot in cast's `LAPEL_SPOTS` if its lapel moves. A [flashback](#flashbacks) can set its own lapel for its span; the front matter's lapel holds everywhere else.

### Flashbacks

A **flashback** replays a few lines from a past episode inside this one, the way a film cuts to a memory. It opens with a `[flashback: …]` stage line, holds 1–8 dialogue lines copied from the earlier script, and closes with `[end flashback]`:

```text
[flashback: week 4, don: remembrance-rest, lapel: poppy]
RON: Who's he going to get in a trade? Nobody wants--
DON (remembrance-point): He's sitting right there.
[end flashback]
```

**The header** is `[flashback: <source>[, don: <gesture>][, lapel: <lapel>|none]]`.

- `<source>` is `week N`, `pilot`, or `<season> week N` (`2027 week 4`), where the season is the year it ends in, as in front matter `season`. The pilot is week 0 of the 2027 season, whatever its own `week` says.
- `don:` is Don's starting pose for the flashback, an ordinary gesture. The header takes no other pose, camera, sound or reaction cues; put those on stage lines inside the block.
- `lapel:` takes a lapel such as `poppy`, or `none` to drop the episode's lapel for the span.
- Leave `don:` or `lapel:` out and Don keeps the wardrobe and lapel he has as the block opens.

**Why the header sets Don's pose.** A wardrobe is spelled in gesture prefixes (see [Don's wardrobes](#dons-wardrobes)), and a line that names no gesture keeps whatever wardrobe Don is holding. Copied lines often name no gesture, so without `don:` they'd play in this week's suit. Set `don:` to a gesture in the wardrobe he wore that week, and copy the lines with their original gestures: a prefixed one such as `alternate-4-thumbs` puts him in that wardrobe exactly as it did the first time.

**Inside the block:**

- 1–8 dialogue lines. Stage lines don't count toward the limit, and they play as written: poses, beats, `fx:`, `sfx:` and `cam:`.
- The monitor shows static as the block opens and keeps it until the first copied monitor cut. Copied cuts show as they aired that week, with that week's team names, logos, colours, owners and player card stats, and each plays the TV-switch sound. They resolve against the block's flashback snapshot (`GLOSSARY.md`), which Publish copies from the past episode (see [Publishing](#publishing)). A cut whose week has no team snapshot, or whose player isn't in that week's player snapshot, shows static on its own while the block's other cuts show.
- To make the monitor match the past week from the first copied line, copy the cut that was on screen in the past episode when the copied lines start, and put it at the top of the block.
- A tag at the top of the screen counts back from this episode: **FLASHBACK · 2 WEEKS AGO** (**1 WEEK AGO** in the singular) within a season, with the pilot as week 0; **LAST SEASON** for the season before, then **2 SEASONS AGO** and so on.
- The studio takes a sepia grade with a vignette and grain, and the voices are muffled. Replayed lines keep their words, timing and delivery, but the voices land close to the original pitch and vowels rather than exactly on them, because those follow each host's running syllable count in this episode. A rewind blip and sound play on the way in, and a softer one on the way out. Both transitions count toward runtime.
- Plates clear on entry and exit. At `[end flashback]`, both hosts' gestures, Don's wardrobe, the lapel, the camera shot and the monitor graphic return to what they were just before the block.

**Errors** block **Publish**: an unclosed block, a nested one, an `[end flashback]` with none open, a block with no dialogue lines or more than 8, a source that is this week or later (or a later season), a missing `week` in front matter (or a missing `season` when the source names one), and an unknown gesture or lapel in the header. The copied lines are never checked against the source episode; close enough is fine.

Publish also blocks, with an error naming the header, when a block with a monitor cut copies from a week that no other published episode holds. A header without a season looks in this episode's season. When the episode has no `season:` either, a block with a monitor cut blocks Publish with an error naming the header. A copied team cue that matches no team in that week's team snapshot blocks Publish too; the editor doesn't check copied team cues, because it has no flashback snapshot to check them against. When the past week has no team snapshot, its team cues aren't checked.

**When to use one.** At most one flashback per episode, and only when a past line really pays off; never force one. Good payoffs:

- a prediction that hit or blew up;
- Ron pulling receipts on Don;
- a running bit coming back around.

Propose it at the angle checkpoint, quoting the exact past lines and the week they aired, so the owner can approve or veto it before drafting. Copy the lines from the approved archive (`assets/coachs-corner/editorial/approved/<slug>/script.txt`) with their original gestures, and fill in the header's `don:` with the gesture Don was holding at that point in the source script, so he enters in that week's wardrobe.

### Camera and sound

`cam:` takes `wide`, `don`, `ron`, `close don`, `close ron`, `monitor` or `auto`. An explicit shot holds until the next one; `auto` goes back to the automatic director (wide, close-ups on `lean`, punch-ins on yells).

`sfx:` takes `horn`, `whistle`, `buzzer`, `organ`, `sting`, `thud` or `desk-pound`. The first six are synthesized in the browser; `desk-pound` is an original, offline-synthesized dry impact WAV. For a restrained hit, use `[don: pound-ready, 220ms]` followed by `[don: pound, sfx: desk-pound, 480ms]`, then explicitly return to a speaking pose. The short lift precedes contact; the contact pose has a tiny settle and two brief impact marks. Motion follows show time, so pause and seek preserve its phase; reduced-motion mode omits the settle and marks. The poses alone are silent, and no new mouth pair is needed for this closed-mouth beat. Each host gets articulated robot syllables in his own voice. Quiet studio ambience runs under the dialogue, and Don's tie adjustment triggers the cloth rustle 7 recording. Every episode opens with a six-second bumper over the theme (`public/coachs-corner/coachs_corner_theme.mp3`), cut to its hits. Sound is on unless the viewer mutes it; the mute is remembered.

### Monitor graphics

`>>` at the start of a line (or `[>> …]` inside one) cuts the desk monitor:

| Command | Shows |
| --- | --- |
| `>> off`, `>> bars`, `>> static`, `>> logo` | Dark screen, colour bars, snow, the show card |
| `>> title "The Draft" "2026–27 season"` | A title card |
| `>> team HH "Leading the league"` | A team with its logo, colours and owner |
| `>> matchup HH 41.5 NPD 38 "caption"` | A head-to-head; scores and caption are optional |
| `>> matchup HH 41.5 NPD 38 final "Week 1 / Final"` | A completed matchup; both scores required; the higher score is labelled Winner |
| `>> pick 3 HH "Ivar Stenberg" "C · Round 1"` | A draft pick; team and detail are optional |
| `>> stat "76th" "Tom Wilson" "overall pick" Lali` | A big number with labels and an optional team. Add `with "Brady Tkachuk"` to stand his NHL headshot beside it; each ` / ` part of the detail then gets its own line |
| `>> list "Standings" HH 3-0, JAGR 2-1, "Everyone else" 0-3` | A table; rows are a team or "quoted label" then a value. A short list of quoted labels reads larger, like `>> list "Canada–U.S. relations" "Trade" Tense, "Don and Brady" It’s complicated` |
| `>> standings "Week 1 standings" HH 1 0 212.35, NPD 0 1 174.20` | A traditional table with Team, W, L and FPts columns; 1–10 rows in supplied order. FPts is the largest figure, in gold, and a table of six rows or fewer gets taller rows. Use `cam: monitor` for a full-league table |
| `>> trophy "Jagr Cup" "Quinn Hughes" "2018–19", "Leon Draisaitl" never` | A league award's trophy art beside 1–4 names, each with when they won it in gold, or `never` in red. The award is any catalogue award with art (`lib/awards.ts`), by name or ID. The writer sources the years from the league's records and cites them in the brief |
| `>> compare Reapers 158 TEEHAW 114.1, G 12 8, *Hit 29 17` | Category-by-category head-to-head; each row's leader is green. A `*` row is highlighted, and cutting to the same compare with a different highlight updates it in place |
| `>> numbers HH 1 goal, 18 assists` | Big numbers side by side, with an optional team and closing `"caption"`. Zeros are red. `>> numbers Lali 0 goals, 0 assists, 0 points with "Tom Wilson" "Oct 12–18 · 3 GP"` heads it with his headshot and name |
| `>> gap "Tom Wilson" "William Nylander" "Nico Hischier"` | Last season's FPts side by side, each later player with his margin over the first |
| `>> split "Alexis Lafreniere" "FP/G" Lali 3.00 "2020–25 · 5 seasons", JAGR 5.11 "This season"` | One player's number on two teams, side by side: each half in that team's colours with its logo, the bigger number in gold and the change between them in the middle. The quoted label after the player and each closing detail are optional. Like wire stats, the numbers are the writer's, sourced and cited in the brief; only his headshot is looked up |
| `>> player "Tom Wilson" Lali hearts "76th overall"` | A player card with his headshot and last season's FPts and FP/G; team, `hearts` and caption are optional |
| `>> wire claim JAGR "Ryan O'Reilly" "Mon. Nov. 9 / C · Nashville"` | A waiver-wire move: headshot, team, and a Claimed / Dropped / Swap / Available stamp. `claim` and `drop` name the team; `swap` names the player in, then out (`>> wire swap HH "Mackenzie Blackwood" "John Gibson" "Sun. Nov. 8"`); `free` has no team (`>> wire free "Kent Johnson" "Unclaimed"`). Each ` / ` in the closing detail is its own line. Add this season's fantasy line with `fpts 83.75 fpg 5.58`. The nth `fpts`/`fpg` belongs to the nth player named (on a swap, the player in comes first). These are current-season values the writer sources from Fantrax and cites in the brief, unlike player cards, which quote last season's archive |

"Last season" is the episode's stats season: the season before `season`, or the earlier one `stats:` names. Players are found by name in that season only. When two players share a name, put the Fantrax id (without its asterisks) after the quoted name, on any player cue: `>> player "Elias Pettersson" #048x9`, `>> gap "Elias Pettersson" #048x9 "Elias Pettersson" #0ab12`, `with "Elias Pettersson" #048x9`. A bare name that matches more than one player is an error that blocks **Publish** and lists each candidate's id, team and FPts. A player with no record that season is a warning, and the card shows no stats. The card's headshot is the NHL's when the player has an NHL identity, found by the one rule every feature shares (`GLOSSARY.md`): the league's verified identity for his Fantrax id in `league/nhl-player-ids.json`, otherwise the one NHL player whose name matches exactly, in his position group, whose current or last NHL team is the team on his record. A player with no record that season is matched by name alone. No identity, no NHL headshot or an NHL failure leaves the Fantrax portrait.

Teams can be named by abbreviation (`HH`), owner's first name (`Jeremy`), full team name or a word of the team name longer than two letters (`Hooterville`), in that order: the first of those that matches anything decides. Only the current abbreviation counts, not a former one or another spelling `league.yml` lists. A cue that matches no team, or two teams the same way (two owners called Nick, a word in two team names), is an error that blocks **Publish** and names the candidates. Every surface checks cues against one team list: each active franchise's current identity with its saved team colours, loaded by `lib/coachs-corner/studio-teams.ts`. The editor and Publish use the live list, the local draft check uses the list captured into `facts.json`, and a published episode shows its team snapshot (`GLOSSARY.md`).

## Publishing

`/admin/coachs-corner` lists every episode. The editor checks the script as you type and lists problems with line numbers (click one to jump to it). The preview is the real player; **Preview from cursor** (Ctrl+Enter) plays from the line at the cursor, and the gutter highlights the line on screen. Ctrl+S saves a draft. **Publish** is disabled while there are errors, including a player cited by a name two players share; publishing freezes the episode's player snapshot (`GLOSSARY.md`), the same rows a local draft's `coachs:stats` captures, and stamps the episode with the current time, and the newest published episode is the one `/coachs-corner` plays. Each episode also has its own page at `/coachs-corner/<slug>`. Slugs are `<season year>-week-<N>-<words>`, like `2027-week-2-recap`, where the season year is the year the season ends in (`GLOSSARY.md`); the editor suggests one from the script's `season`, `week` and title, and publishing rejects a slug whose leading year doesn't match `season`. A slug with no leading year, like the pilot's `opening-week`, is allowed.

**Save draft** and Ctrl+S only save unpublished episodes. To change a live episode, use **Update published episode**, which validates the entire script again. To work on it as a draft, unpublish it first. The database also enforces this rule, including when an old editor tab tries to save after another tab published the episode. There is no separate publish-by-ID shortcut.

Only one published episode can hold a season and week, so a flashback header always names one episode. Publishing a second one fails with an error naming the episode that holds the week. Drafts can share a week, so a replacement can be drafted before the original is unpublished.

The runtime, title, season and week stored with each episode are a cache of the episode module's summary, for the listing surfaces (home hero, episode picker, admin list). The home hero also loads the latest episode in full, through the same cached single-episode loader as its page, and compiles it for Don's opening wardrobe and the lapel. After a compiler change, `npm run coachs:verify-summaries` lists rows that no longer match their script, field by field; add `-- --fix` to rewrite them. It never touches the player or team snapshots or the first air date. Publishing or unpublishing any episode afterwards clears the cached listings.

Episodes live in `league.coachs_corner_episodes`. Apply migrations `0010_coachs_corner.sql` (episodes), `0011_coachs_corner_players.sql` (player snapshots), `0017_coachs_corner_teams.sql` (team snapshots), `0035_one_published_episode_per_week.sql` (one published episode per season and week) and `0036_flashback_snapshots.sql` (flashback snapshots) to the intended database before deploying this version. `0035` stops without changing anything if two published episodes already share a season and week, and names them; unpublish one or fix its week first. `npm run db:migrate` uses the configured database; do not run it against production during a local review. Missing migrations and database failures surface as errors, rather than being cached as an empty archive. The pilot is the fallback after a **successful** query finds no published episodes.

Release check, 2026-10-17: the user authorized the production migration. Vercel's production `DATABASE_URL` and the local migrator's `DATABASE_URL_V2` were confirmed to identify the same Neon database. Both Coach's Corner migrations were already recorded; `npm run db:migrate` completed successfully without adding migration records. The nullable `players` JSONB column, unique slug index and publication index were verified afterward. No episode records were changed and no deployment was made.

Publication saves the referenced players' statistics and headshot URLs with the script. Later views use that snapshot, so imports do not silently change an old show's graphics and public requests never call the NHL APIs. An episode keeps the snapshots it aired with (`docs/adr/0013-episodes-keep-the-snapshots-they-aired-with.md`). No save clears them. **Update published episode** and publishing an unpublished episode again keep every stored row, including rows for players the script no longer cites. They look up only the players the script newly cites, at the episode's stats season, and add them. There is no control to refresh a stored snapshot; fix a wrong row with a database edit. Republishing also keeps the episode's first air date, so the episode picker's newest-first order (and the episode `/coachs-corner` opens on) never changes because an old show was edited. Episodes published before the snapshot migration use cached league statistics and existing portrait URLs until their next publish stores a snapshot. The accepted opening-week pilot uses its own 2025–26 YOFHL DB snapshot in `lib/coachs-corner/pilot-players.json`, also archived with its approved screenplay. An unavailable optional NHL headshot falls back to the existing portrait; a failed database lookup prevents publication.

The first publish also freezes the whole live team list on the episode as its team snapshot (`GLOSSARY.md`). A later publish keeps the stored one. Publish checks every team cue against the team snapshot the episode will show, and so does the editor for an episode that has one, so a cue for a team renamed since it aired must use the old name. The episode then shows the names, abbreviations, owners, logos and colours it aired with. When an owner replaces a logo, the old file is deleted only if no team season, no team snapshot (the pilot's included) and no flashback snapshot shows it. A new draft stores no team snapshot, and saving a draft keeps the one a published episode stored. Episodes published before `0017` have none and follow the live list until their next publish stores it. The pilot's own team snapshot is `lib/coachs-corner/pilot-teams.json`, captured from the database on 2026-11-09.

For each past week a flashback cuts to, Publish copies that week's whole team snapshot and player snapshot onto the episode as its flashback snapshot (`GLOSSARY.md`, `docs/adr/0012-flashbacks-copy-their-source-at-publish.md`), keyed by the week. It finds the one published episode at that season and week, never the episode being published. A flashback to the pilot copies `pilot-teams.json` and `pilot-players.json`. A past episode with no team snapshot or player snapshot is copied with none. A week whose blocks have no monitor cut isn't copied. Every later publish keeps a stored week's copy, even after the past episode is edited, and copies only the weeks the script newly names; two flashbacks to the same week share one copy. The viewer gets the flashback snapshots with the episode, so flashback graphics cost no database read of their own. Local drafts and the admin preview have none, so their flashback cuts show static.

Publish never blocks on a flashback cut that will show static. Instead it adds a notice after **Published.** in the editor's status line, one per week and reason: the week has no team snapshot and the cut names a team, or the week's player snapshot lacks a player the cut cites. Each notice names the week and the number of cuts, like `Flashback to 2027 week 2: source has no team snapshot, 3 cuts will show static.` A player notice also names the missing players.

The archive and individual episode pages use Next's caches. New episode URLs are generated on their first request without a deployment. Publishing, updating, unpublishing, and deleting a published episode invalidate the archive and affected URLs, including both sides of a rename. Draft-only saves and deletes invalidate only admin pages. Development deliberately bypasses the data cache; verify caching with a production build.

Shared media is served from content-hashed URLs under `/coachs-corner/media/` with `Cache-Control: public, max-age=31536000, immutable`. Run `npm run coachs:assets` after source edits; it also runs before `npm run dev` and `npm run build`. Commit `lib/coachs-corner/media.json` and the generated media files with the source edits. The generator retains older versions so previously cached pages can still load them. Never edit a hashed file directly or reuse its URL for new bytes. Original source URLs retain normal mutable caching. No object-storage service or paid hosting component is added.

### AVIF artwork

The player, homepage studio and episode share card load static AVIF artwork only, at 640 px and 1254 px. There is no WebP fallback, so browsers without AVIF support (such as Safari before 16) show no hosts. There is no image transformation on a viewer's request and no new service or subscription.

An episode link pasted into a chat unfurls with its own 1200×630 preview from `app/coachs-corner/[slug]/opengraph-image.tsx`, drawn on the server by `lib/share/episode-preview.tsx` from the same episode share card data, with the label and title as the headline and the pull quote as the description (`lib/coachs-corner/episode-metadata.ts`). Satori can't decode AVIF, so the route converts the two 640 px poses it needs to PNG with `sharp`, and it sets type in the static Archivo instances in `assets/fonts/archivo/` (SIL Open Font License). Those fonts, the art conversion and the cards' glows and slabs live in `lib/share/preview.tsx`, which the site-wide default preview (`lib/share/site-preview.tsx`) draws on too. It reads the episode through the page's tag-cached lookup, so publishing or republishing refreshes it; chats that already stored a preview keep it.

The pose art lives in `assets/coachs-corner/robots-v2/`, outside `public/`, so it is not deployed. `npm run coachs:assets` generates AVIF directly from the original PNG artwork there, using quality 65 and full 4:4:4 colour resolution. It uses each WebP export's dimensions for the matching 640 px or 1254 px version, then copies only the AVIF files to `public/coachs-corner/media/` under hashed names. `lib/coachs-corner/media.json` keeps the `/coachs-corner/robots-v2/…` names as stable keys. Keep PNG and WebP art edits in sync. Commit the generated `.avif` sources, their hashed copies, and `lib/coachs-corner/avif-build.json`. The build record checks source bytes, dimensions, encoder settings and output hashes, so unchanged builds reuse the encoded files. Missing or corrupt output is regenerated when its PNG master is available. For an optimized-only wardrobe such as Remembrance Day, the committed AVIF is checked against its recorded hash and dimensions; restore the local master to regenerate a missing or corrupt export.

The 19-pose set at this setting is 938,725 bytes at 640 px, down from 1,579,092 bytes for WebP, and 2,160,720 bytes at 1254 px, down from 5,875,338 bytes. These are artwork totals, not the entire page transfer. The files are shared across episodes and can remain in the browser cache.

Keep the WebP exports in the art folder. They are not deployed, but the catalog previews display them and the generator reads their dimensions, so deleting them would break the build workflow.

**To restore a WebP fallback**, publish the WebP exports again in `scripts/coachs-corner/assets.mjs` and give `Artwork` a `<picture>` with an AVIF `<source>`. This adds the WebP set back to every deployment.

The conversion is lossy. Local 1920 × 1080 fullscreen comparisons showed no obvious colour shifts or transparency halos; 200% inspection showed slight smoothing in fine shading and edges. Treat this as a visual judgement, not a promise of pixel identity. To repeat the comparison, run `npm run test:coachs:production -- --keep --art-review`, then open `/art-review` on the local test server. That comparison route and the route serving the WebP exports for it exist only in the disposable build. They never ship as application routes.

Mouth pairs are separate illustrations with small differences in their clothing. Swapping the complete illustrations on every syllable makes the suits shimmer. The player now holds the closed-mouth body and overlays only the talking mouth region. Actual gesture changes still replace the full pose. This applies to AVIF and WebP, uses the existing files, and does not change script timing or add downloads. The comparison route's **Mouth motion** view shows whole-image swapping beside the fixed-body rendering for every mouth pair in the manifest, including Don's three pairs in each optional wardrobe. Review the face clip boundaries in cast's `MOUTH_CLIPS` (`lib/coachs-corner/cast.ts`) when replacing or adding mouth-pair illustrations.

The final release check on 2026-10-17 passed 59 feature tests, an optimized production build with type checking, and eight production publishing/cache checks against disposable Postgres. Browser checks across the artwork and TV-border revisions covered the complete 4:32 pilot at 1.5×, fullscreen, a 390 px layout, pause/resume, seeking, line navigation, mute, speed changes, replay, AVIF failure recovery and forced WebP rendering. All 38 AVIF files decoded at their expected dimensions. A before/after browser-frame comparison confirmed the clothing stays steady with the mouth overlay. These checks used the desktop in-app browser; physical devices and Safari were not tested. The production migration status is recorded above; the feature remains undeployed by this review.

Run `npm run test:coachs` for script, audio, asset-versioning, publishing, and data-cache tests. It includes the golden timelines: `lib/coachs-corner/goldens/` holds every published episode's script and compiled timeline, and each must still compile exactly as it shipped. After publishing an episode, add it with `npm run coachs:goldens`, which only reads the database. If a compiler change is meant to alter shipped shows, refresh the snapshots with `npm run coachs:goldens -- --update` and say so in the change; the export never overwrites one otherwise. `npm run test:coachs:production` builds a disposable source copy and exercises authenticated server actions, full-route caching, invalidation, outage recovery, and HTTP media headers against in-memory Postgres. It uses dummy credentials, does not read `.env` files, and never deploys. Logs remain in `.cache/coachs-corner-verify-*`; `-- --keep` leaves the local test server available for browser review until Ctrl+C. Its `public` and `node_modules` entries are links to the workspace; do not recursively traverse those links during cleanup.

### Adding or replacing artwork

Episodes using existing gestures inherit the AVIF artwork and the fixed-body mouth animation. Their authors only need the usual draft check and playback review. Follow these extra steps when artwork changes:

1. Keep an untrimmed, transparent 1254 × 1254 master PNG for each pose in `assets/coachs-corner/robots-v2/`. Export matching full-size and `-640.webp` files from that same master; the generator sizes each AVIF from them and the catalog previews display them. The asset generator creates AVIF, not WebP, so replacing a PNG alone leaves the previews showing old art. Preserve the hosts' scale and placement across a mouth pair.
2. Register a new action in the host's action table in `lib/coachs-corner/cast.ts`, which gives it to every wardrobe, and record its assets and generation provenance in the artwork catalog. For a distinct closed/open mouth pair, add the normal open pose's art suffix to cast's `MOUTH_CLIPS`. Keep the closed body visible and confine the overlay to the face; clothes, hands and hair must stay still as the mouth changes. A pose used as a full-body expression should have its own ID rather than reusing a clipped mouth-overlay ID.
3. Run `npm run coachs:assets`. Include the PNGs, both WebP sizes, generated AVIFs, hashed files under `public/coachs-corner/media/`, `lib/coachs-corner/media.json` and `lib/coachs-corner/avif-build.json` with the change. Retain older hashed files for cached pages. Encoding happens locally or at build time, with the existing free tooling.
4. Run `npm run test:coachs` and the draft's `coachs:check`. For an art change, use `npm run test:coachs:production -- --keep --art-review` to compare the actual components at `/art-review`; its mouth-pair choices come from the manifest's `mouthPairs`. Check AVIF against the WebP export at fullscreen, light/dark backgrounds, and a narrow viewport. In **Mouth motion**, watch repeated open/close transitions and check for visible clip seams or changing clothes. The catalog's `preview.html` swaps whole illustrations and cannot verify the player's mouth overlay.
5. Watch the affected passages in the real episode at normal speed, including gesture changes, close-ups and monitor shots. Check pause/resume and seeking across those cues. Record the browser, viewport, any visible smoothing or colour/edge changes, and untested devices in the episode's `review.md`. Fix a visible regression or disclose it before approval; file-size savings alone are not a quality check. The TV's bezel should remain dark with red or blue cards; its frame is CSS, separate from the host artwork.

## How playback works

- `lib/coachs-corner/script.ts` parses a script into events and diagnostics.
- `lib/coachs-corner/episode.ts` is the only place a script is parsed and compiled. `episodeFrom(script, { slug, teams })` returns the episode every surface reads (timeline, audio cues, opening picture, pull quote, label, player and team refs, diagnostics and summary). Passing `teams` adds the team cue errors from `lib/coachs-corner/teams.ts` to the diagnostics. Pages and the editor compile once and pass it on; the player never parses. Public pages send the script and compile it in the browser with the same function, because the compiled episode is about fifty times the script's size.
- `lib/coachs-corner/timeline.ts` compiles events into an absolute timeline (word reveal times weighted by syllables, mouth flaps, poses, monitor cuts, camera, sounds) and answers `frameAt(timeline, t)` as a pure function. Seeking, scrubbing, skipping lines and the admin preview all read the same frames. Syllables come from each word's spoken form (`lib/coachs-corner/spoken-numbers.ts`), which turns digits into the words they're said as ([Numbers](#numbers)); the plate still shows the word as written.
- `components/coachs-corner/` renders the frame: `use-show.ts` runs one animation-frame clock and re-renders only when something visible changes, `studio.tsx` draws the set and speech plates, `monitor.tsx` the graphics, and `audio.ts` plays synthesized voices, effects, ambience, and recorded samples.
- A new `fx:` effect is one entry in the effect registry, `lib/coachs-corner/effects.ts` (its default length, its optional sound and whether that follows playback speed, and its particles), plus its particle drawing in `lib/coachs-corner/particles.ts`; the parser, audio cues and studio all read the registry.
- Before the first play the page shows the bumper's last frame as a title card, and the same card wipes back in when the episode ends.
- The rafters behind the hosts hang the league's eight most recent championship banners, in each champion's colours.
- Each pose has 640 px and 1254 px AVIF files. Only the poses an episode uses are loaded; those poses are still loaded eagerly to keep pose changes immediate.
- Reduced motion turns off the camera moves, shakes, word animations and crossfades and keeps the timing and type.
- A seek, scrub, line skip or replay is a jump: the studio cuts straight to the frame it lands on. Both hosts' poses swap with no crossfade, and the monitor graphic is already up, with no fade-in, static or build. Playing on from there crossfades as usual. (A crossfade hides the old pose on a timer, so crossfading after a jump could leave no pose on screen whenever the new pose's fade started late.)

Tests: `node --import tsx --test lib/coachs-corner/*.test.ts`.

## Mobile playback

The phone player uses a taller studio, 16px minimum dialogue, and two complete caption rows. Captions remeasure when the player resizes, including rotation while paused. The control rail keeps every action at least 44px wide and tall, with an extra row on the narrowest phones. Horizontal timeline drags seek; vertical swipes scroll the page without changing the playhead.

Fullscreen scales the studio and its text from the actual picture width. Rotated phones get a single control row below the picture. If native fullscreen is missing or rejected, the player expands in the page with an Exit full screen button, Escape support, and restored focus and background scrolling on exit.

Run `node scripts/coachs-corner/verify-mobile.mjs` against a running local app. It requires Playwright (`PLAYWRIGHT_MODULE` can point to an existing package directory, and `PLAYWRIGHT_EXECUTABLE` can select an installed Chromium executable). `COACHS_BASE_URL` defaults to `http://localhost:3000`. Checks cover 320–1440px layouts, paused rotation, portrait and landscape fullscreen, the fullscreen fallback, touch dragging versus page scrolling, cancellation, playback, sound, speed, and replay. Screenshots go to `.cache/coachs-mobile/`. These are Chromium emulation checks; physical Galaxy devices, Samsung Internet, and Safari need device testing.

## Episode audio

The approved studio mix is the default for every episode, including the complete first episode at `/coachs-corner/opening-week`. It uses Don's softened robot voice at 120%, Ron at 200%, studio ambience at 45%, cloth rustle 7, and the original synthesized TV switch at 100%. The intro theme stays; there is no background music during dialogue. Audio is generated from each episode's full script, so new episodes inherit this mix without separate sound authoring.

### Audio A/B preview

`/coachs-corner/audio-preview` plays a 41-second excerpt with normal dialogue, a shout, TV screen changes, and Don's tie adjustment. A uses the approved episode mix. B starts with the same mix and lets you audition replacements. Both use articulated robot syllables, quiet studio ambience, and cloth rustle 7 for the tie. The existing intro theme plays in both. There is no background music.

Switch A/B during playback to keep the same playhead. The passage buttons replay the opening, dialogue, Don's outburst, or the lead-in to the tie adjustment. The five sliders change mix B. Under **Swap individual sounds**, choose a local WAV, MP3, or OGG for either host, the room, the tie, or the monitor. Files are decoded locally and never uploaded. File selections and levels last until the tab reloads. Reset restores that sound's built-in source and level.

The default episode mix has Don at 120%, Ron at 200%, and studio ambience at 45%. Ron's larger boost brings his normal speaking voice forward; the lower room level keeps the hiss behind the dialogue.

Don's voice uses a low sawtooth buzz, softened attacks and moderate pitch accents. His vowel body is longer and fuller than the sharply articulated revision, with reduced rasp, formant emphasis and high frequencies. His yell retains extra energy with a gentler pitch break. Ron uses a smoother triangle tone, small pitch changes and softer word accents. Short envelopes leave space between syllables; word starts receive more emphasis than inner syllables. Punctuation resolves a phrase, while an unfinished line holds its pitch and clips its tail. Taking over an unfinished line gives Don an extra attack; Ron stays restrained. These are stylized robot syllables, not text-to-speech recordings.

**Compare TV switches** offers three prepared CC0 Freesound recordings: CRT click, Relay snap, and Channel fuzz. Each button selects B, restores the TV level to 100%, and replays the same screen changes with a 0.7-second lead-in. Switch to A to compare with the current TV cue. These choices stay in the preview until one is adopted as the default.

**Compare cloth rustles** retains the three prepared CC0 Freesound recordings. Each button selects B, restores the tie level to 100%, and replays the same movement with a 0.7-second lead-in. The choice stays in B for later playback. Reset or reload restores cloth rustle 7. The source links are beside each option; processing tools, rebuild instructions and source-quality notes are in `scripts/audio/README.md`.

### Keep a replacement as the default

1. Put the audio file in `public/coachs-corner/audio/`.
2. Edit its entry in `lib/coachs-corner/sound-bank.ts`. For example, inside `STUDIO_SOUND_BANK`:

```ts
tie: {
    source: { files: ['/coachs-corner/audio/tie-soft.wav'] },
    gain: 0.8,
},
don: {
    source: { files: [
        '/coachs-corner/audio/don-ah.wav',
        '/coachs-corner/audio/don-oh.wav',
        '/coachs-corner/audio/don-eh.wav',
    ] },
    gain: 1,
},
```

File lists rotate predictably. Voice files should start immediately and contain one short syllable, roughly 80–200 ms. Playback trims and fades them to fit the speaking slot and changes pitch with delivery. The room file loops, so use a seamless recording without music or prominent individual events. Effects play once. All sources have an independent linear gain, with 0 meaning muted and 1 meaning the designed level. Custom recordings may need a lower or higher gain than the synthesized source.

The same bank also names `monitor`, `thud`, `sting`, `horn`, `whistle`, `buzzer`, and `organ`, so any effect can become a file without changing the player or script parser. `ROBOT_VOICES` controls each host's timbre, attack, length, level and pitch range; `ROBOT_DELIVERIES` controls the articulation, brightness and rasp of each emotion. `DON_DELIVERY_TUNING` softens Don's shout and fills out his syllables independently of Ron. `STUDIO_ROOM` and `TIE_RUSTLE` hold the ambience and Foley controls. These all live in `sound-bank.ts`; `robot-voice.ts` applies the script's word and phrase cues. The intro theme remains the existing separate MP3 referenced in `player.tsx`.

The public player defaults to `CURRENT_SOUND_BANK`, which now points to `STUDIO_SOUND_BANK`. Editing that bank changes the episode defaults as well as the preview baseline. Slider and sample selections in the preview remain local to mix B. `CLASSIC_SOUND_BANK` preserves the original voices without room ambience or tie Foley. `audio-cues.ts` maps the existing timeline to sound events; the tie cue fires only on entering the tie gesture during playback. Seeking is silent, and playback stops on a hidden tab. Each player owns its audio graph, with cleanup on pause, mute, seek, and unmount. Sample files are fetched and decoded once per player, never per syllable.

## New episode badge

The desktop navigation and mobile Browse menu show a red **New** badge until the viewer starts the latest episode. Opening its page or watching an older episode does not dismiss it. Watch, Play, and keyboard playback all count; admin previews do not.

Viewing is stored in this browser's localStorage under `coachs-corner:seen:v2:`, using the episode id and publication timestamp, so renaming a slug keeps an episode seen. It survives reloads and updates other open tabs. A newly published or republished episode gets its own marker, so the badge returns when the navigation loads that episode. Clearing site storage also resets it. If storage is blocked or full, dismissal lasts for the current visit only.
