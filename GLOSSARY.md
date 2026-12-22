# YOFHL

The Ye Olde Fantasy Hockey League: a keeper fantasy hockey league among friends, played on Fantrax since 2018. This site is its archive, live scoreboard and show.

## Teams

**Franchise**:
One club's continuous membership in the league, kept across renames, rebrands and owner changes. Paddyville Lucifers and Hub City Hyman Hounds are the same franchise.
_Avoid_: team (when you mean the persistent club), club

**Team season**:
How a franchise was entered in one season: its name, abbreviation, logo and owner that year.
_Avoid_: stint, era

**Current identity**:
The name, abbreviation and logo a franchise shows today. The owner's chosen name and logo win; otherwise it is the latest team season's, or the franchise's own before its first season.
_Avoid_: display name, current team name

**Season identity**:
The name, abbreviation and logo a franchise showed in a given season, taken from that team season. History always shows the season identity, so Hub City stays Hub City in 2020.
_Avoid_: historical name, old name

**Former names**:
Every season identity name a franchise has used that differs from its current identity.

**Club name**:
A current identity name split into place and nickname ("Paddyville" / "Lucifers"). A franchise renamed by its owner has no split; its full name is its nickname.
_Avoid_: short name

**Defunct**:
A franchise that folded after a given season and no longer plays. It keeps its history.
_Avoid_: retired, inactive

## Seasons

**Season year**:
The year a season ends in. `2027` is the 2026–27 season. Every URL, slug, column, variable and file past the Fantrax adapter uses it; Fantrax's own start year never leaves `lib/fantrax/`, and the NHL's own season IDs (`20262027`) never leave the NHL module (`lib/nhl/`), which keys a player's NHL seasons by season year.
_Avoid_: start year, Fantrax year

**Published season**:
A season with a champion, or one whose playoffs were cancelled. Only published seasons get pages, banners, picker entries and search results. Ask the season archive (`lib/seasons.ts`) instead of writing another filter.
_Avoid_: completed season, archived season

**Latest season**:
The newest published season.

**Current season**:
The newest season in the database that is not yet published, or none. While a season is being played it is that season, once the season import has opened it. It is not derived from Fantrax; what Fantrax has now is the live season.
_Avoid_: active season

**Cancelled season**:
A season whose playoffs did not happen (2019–20). It is published and has no champion.

**Draft year**:
The calendar year a draft or lottery is held in: the season year minus one. "2026 Draft" and "2026 Draft Pick, Round 1" belong to the 2026–27 season. This matches Fantrax and the NHL and is not drift.
_Avoid_: draft season

**Live season**:
The season being played, as Fantrax has it now. Once the season import has opened it, the archive holds it too, as the current season, and the season sync keeps it current. Read Fantrax's view through the live season module (`lib/fantrax/live-season.ts`).
_Avoid_: current season (when you mean what Fantrax has now)

**Frozen season**:
A season whose last week's correction window has closed, so nothing Fantrax holds for it can change. The Fantrax refresh and the season sync stop for it. It is usually published a week before it freezes.
_Avoid_: completed season, finished season, off-season (for the season itself)

**Saved snapshot**:
The live season's last capture from Fantrax, which the site reads instead of asking Fantrax on every visit. It goes stale a day after it was captured, as when refreshes are missed, except for a frozen season, whose saved snapshot is final. While Fantrax can't be read, only the home page shows a stale one: its rosters and schedule, dated, with standings from Fantrax's website.
_Avoid_: snapshot (alone: Coach's Corner has player and team snapshots), cache

**Fantrax refresh**:
The capture of the live season from Fantrax into the saved snapshot, four times each evening and once overnight after the late games. It publishes only when the capture differs from the saved snapshot or is the first since a week ended, and stops once the live season is a frozen season. Each scheduled run also settles Pick'em, which stops on its own once the season's Pick'em is complete.
_Avoid_: sync (that is the season sync), import

**Week**:
One Fantrax scoring period. "Lineup period" in the roster browser is Fantrax's own label, shown to owners as they see it on Fantrax, so that wording is not a breach of this term.
_Avoid_: period, outside the Fantrax adapter

**Roster period**:
One of Fantrax's daily lineups: a day's rosters, from that day's first game to the next day's, so not midnight to midnight. A roster period belongs to the week it starts in. The season sync reads them for the automatic championship roster.
_Avoid_: day, period (on its own)

**Final week**:
A week whose scores are settled, either automatically because the standings records add up or by hand in admin.

**Regular-season game**:
One pairing in a week before Fantrax's first playoff week. From 2027 the season sync stores each one once its week is final, as a game with the regular stage and its week number as its round; earlier seasons' are in `lib/rivalries/regular-season-history.json`.
_Avoid_: matchup (on its own, when the stage matters)

**Matchup format**:
The kind of week a regular-season game was played over, which decides which games the record book compares. Weekly is any week of up to seven days in 2019, or a seven-day week from 2027. Bi-weekly is a week shorter than seven days after 2019. A week longer than seven days has no format, and neither do the few seven-day weeks of 2020–2026, so the checked-in history's records hold.

**Playoff round**:
The Quarterfinals, Semifinals or Final, each one Fantrax week, which can be longer than seven days: the 2027 Final is a single two-week week. The rounds start at Fantrax's first playoff week; every earlier week is the regular season.

## Players

**Player ID**:
Fantrax's identifier for a player (`02b81`), the same in the archive, the live season, URLs and scripts. Fantrax's CSV exports wrap it in asterisks (`*02b81*`); the Fantrax CSV reading code strips them, and that wrapped form never gets past it.
_Avoid_: archive ID, Fantrax ID (as if they were different things), slug

**NHL identity**:
The NHL's own ID for a player (`8475158`), which their NHL profile is read by. Every feature finds it the same way, through the NHL module (`lib/nhl/`): the league's verified identity for the Player ID when `league/nhl-player-ids.json` has one, otherwise the one NHL player whose name matches exactly once accents and punctuation are stripped, narrowed by position group and then by NHL team. No match, or more than one, is no NHL identity, never the closest name, so the two Ryan O'Reillys are never given each other's record.
_Avoid_: NHL ID (in prose), NHL match, NHL player (when you mean the ID)

**Games played**:
The NHL regular-season games a player appeared in during a season, as Fantrax counts them, whether or not anyone rostered or started them. Each player season stores it (0 for none): 2019–2026's from a checked-in history file (`league/games-played-history.json`), later seasons' from the season sync. Only career FP/G uses it, and the site never shows it.
_Avoid_: games (alone), GP (in prose), starts, games rostered

**Career FP/G**:
A player's FPts across every season they have games played in, divided by their games played across those seasons. Seasons with zero or negative FPts count. A franchise page's FP/G for a player is the same over their seasons with that franchise. A season's FP/G is Fantrax's own.
_Avoid_: average FP/G, mean FP/G

**Skater categories**:
A skater's goals, assists, shots, hits and blocks for a season, the record book's player categories. 2019–2026's are in a checked-in history file (`lib/records/player-category-history.json`); from 2027 the season sync writes them onto each skater's player season from Fantrax's skater table. A skater with no games played has zeros; a goalie has none.
_Avoid_: stats, player stats (FPts and FP/G are stats too), categories (alone, when a team's could be meant)

## Importing

**Season import**:
Replacing whole seasons' imported data (standings, player seasons, playoff games and their history files) from a folder of Fantrax CSVs, after syncing the league configuration. It also opens the live season in the archive, with its teams from the league configuration, before it has any CSVs. For the season being played it is the repair path, not the normal one. It never overwrites championship rosters or awards, and reapplies saved bracket corrections. It is one call in the season import module (`scripts/db/lib/season-import.ts`); `npm run db:import` only parses arguments, migrates, runs it and prints the result.
_Avoid_: sync, load, the importer (when you mean the rules rather than the command)

**Season sync**:
The daily write of the live season into the archive, once the season import has opened it: each team season's record and points and each player season (with its skater categories) straight from Fantrax, the season's weeks, each regular-season week's games and each playoff round's games once the week is final, and the champion's automatic championship roster. It never writes a team season's identity, an award, a bracket correction or a saved championship roster, and it stops once the season is a frozen season. It is one operation in the season sync module (`lib/season-sync/create-season-sync.ts`); the morning cron and the admin "Sync season stats" action only call it.
_Avoid_: import (for this), refresh (that is the Fantrax refresh)

**Automatic championship roster**:
The championship roster the season sync writes when the season first has a champion: everyone on the champion's roster outside the minors on any day of the playoff weeks it played. It is the season sync's until the league owner saves it in the roster editor, and is replaced if the champion changes before then.
_Avoid_: default roster, generated rings

**Season status**:
What a season has so far: teams, players, games, champion, ring roster, distinct awards against those expected, and bracket corrections. One query (`lib/data/season-status.ts`) feeds both the admin season checklist and the season import's printed summary.

## Editing

**Curated edit**:
A change an admin or owner makes through the site (identity, profile, curated history), as opposed to data synced from Fantrax. Each kind is one function in the curated edit module (`lib/data/curated-edits.ts`) that checks, writes, refreshes views and expires cached pages.
_Avoid_: admin write, mutation

**Actor**:
Who is making a curated edit: the admin or one owner. The owner session module (`lib/owner/create-owner-session.ts`) resolves it; the curated edit module decides what it may change.
_Avoid_: user, editor, principal

**Owner session**:
A signed-in owner's five-day session, started by signing in or claiming a team and ended by signing out or a password reset. The owner session module owns it, along with what signing in, claiming and saving a team do.
_Avoid_: owner auth, login

## Pick'em

**Pick'em**:
The season-long contest in which owners call the winner of every regular-season matchup. Each season has its own; playoff rounds are not part of it.
_Avoid_: predictions, pool

**Pick'em pick**:
One franchise's call of which franchise wins one matchup. Winner only, with no score or margin. A franchise may pick its own matchup, either way. Always qualified, since a bare "pick" is a draft pick.
_Avoid_: prediction, vote, selection

**Lock**:
The moment a week's Pick'em picks close: noon Eastern on the week's first day. Before it, a pick can be changed freely and only its owner sees it; after it, nothing changes and everyone sees every pick.
_Avoid_: deadline, cutoff, close

**Pick'em entry**:
One franchise's part in a season's Pick'em: its picks and its record. It belongs to the franchise and is shown under its owner's name.
_Avoid_: player, participant, account

**Pick'em record**:
An entry's correct and wrong picks over final weeks. A pick on a tied matchup is neither, and a matchup left unpicked is neither.

**Pick'em leaderboard**:
A season's Pick'em entries ranked by correct picks, then by fewer wrong picks. Entries still level share the place. Always qualified, since the leaderboard at `/stats` ranks players.
_Avoid_: standings, table

## Awards

**Award**:
A league honour given once a season: the Jagr Cup, the Prime Minister's Trophy, the six individual awards and GM of the Year. Each has a name, which its URL uses and never changes, and a label, which is what the site shows (the Teemu Trophy's label is "Teemu Selanne Trophy"). Team awards go to a team season, individual awards to a player.
_Avoid_: trophy (for awards in general; several awards' names end in "Trophy")

**Award winner**:
Who an award went to in one published season, however it was decided: worked out from results, entered by hand, or published from an award vote. A season can have more than one when a tally leaves candidates level.
_Avoid_: recipient, champion (that's the Jagr Cup's winner alone)

**Jagr Cup**:
The award for the league champion, the team season that wins the Final. A cancelled season has no Jagr Cup.
_Avoid_: championship (when you mean the award)

**Prime Minister's Trophy**:
The award for the team season with the most fantasy points in a published season. If two or more are level on the most, nobody wins it that season.
_Avoid_: scoring title, points title

**Released award**:
An award the league owner has let out. An award that isn't released yet still appears on ballots and in tallies, and its own page shows its published winners, but no list of awards shows it.
_Avoid_: live, published (that's a season or a vote's winners)

**Listed award**:
An award that lists of awards show: navigation, the award gallery, search, the award API and trophy cases. It is released, and if it's a voted team award, it also has a published winner.

## Award voting

**Award vote**:
One season's vote on its awards, from the admin opening it to the winners being published. It is held after the Final, covers every voted award at once, and starts with the 2027 season; earlier seasons' winners were entered by hand and have no tally.
_Avoid_: election, poll, vote (alone, for a ballot or one ranking)

**Rehearsal**:
An award vote on the season before the live season, prepared and previewed by the league owner like a live one but never opened: no ballots, tally or winners, and owners never see it. It lets the league owner check a real ballot (2025–26's) before the first live award vote.
_Avoid_: dry run, test vote

**Voted award**:
An award decided by an award vote: the six individual awards and GM of the Year. The Jagr Cup and the Prime Minister's Trophy are worked out from results and are never voted.

**GM of the Year**:
The voted award for the franchise that was best run over a season, judged on its draft, its moves from the draft to the end of the regular season, and how the team finished. Rosters are frozen between the Final and the draft, so there are no offseason moves to judge. It goes to a team season and celebrates that season's owner. A franchise can't rank itself.

**Ballot**:
One franchise's rankings for every voted award in an award vote, cast by its owner. Only a complete ballot counts: every rank of every award filled. It can be changed until the ballot lock, and becomes public when the winners are published.
_Avoid_: vote, submission, entry (that's Pick'em)

**Void ballot**:
A ballot the admin has thrown out, with a reason. It adds nothing to any tally, and is published with its reason alongside the ballots that counted.
_Avoid_: rejected, deleted, spoiled

**Ballot lock**:
The moment an award vote's ballots stop changing. A franchise with no complete ballot by then has no say. Always qualified, since a bare "lock" is Pick'em's.
_Avoid_: deadline, cutoff, close

**Candidate**:
A player, or for GM of the Year a team season, that may be ranked for one voted award. Each award has its own candidates: defensemen for the Bobby Orr Award, goalies for the Hasek Trophy, Calder-eligible rookies for the Teemu Trophy, players on the finalists' rosters during the Final for the Danny Briere Award. A player needs at least 100 fantasy points in the fantasy regular season to be a candidate for any award but the Danny Briere Award, which judges the playoffs.
_Avoid_: nominee, finalist (that's a team in the Final), option

**Tally**:
One voted award's scored result: every ranked candidate's points, first-place votes and place. Individual awards are ranked five deep for 10, 7, 5, 3 and 1 points, GM of the Year three deep for 5, 3 and 1. Level candidates are split by first-place votes, then second-place votes and so on, and share the award if still level. The admin approves a tally or reopens the vote, and never edits it. It is kept for good.
_Avoid_: results, score, count

**Move value**:
The fantasy points a player scored from the day a franchise acquired them until they next left its roster or the regular season ended: gained by the franchise that got them, lost by the one that gave them up. Bench days count. A day's points go to whoever holds the player after that day's moves, and a move before the season's first day counts from it. A drop's move value is what it cost: the points the player scored from the drop until the regular season ended or the franchise got them back. It is what GM of the Year's transaction summary ranks moves by.
_Avoid_: impact, worth, net points

## Coach's Corner

**Script**:
The plain-text screenplay an episode is written and stored as: front matter, lines, stage directions and monitor cues.
_Avoid_: screenplay (in code), source

**Episode**:
Everything a surface needs from one script, compiled once by the episode module (`lib/coachs-corner/episode.ts`): meta, diagnostics, timeline, audio cues, opening picture, opening wardrobe, pull quote, label, player refs and summary.
_Avoid_: show (the whole program is the show)

**Player snapshot**:
The frozen stats for every player an episode cites, from the episode's stats season (the season before the episode's, unless the script names an earlier one). Players are resolved by name, or by Fantrax id when names collide. Stored on the episode when it's published and kept as it aired: a later publish only adds players the script newly cites.
_Avoid_: player stats (when you mean the frozen set), studio players

**Studio team list**:
Every active franchise's current identity, owner and saved team colours: the teams Coach's Corner resolves team cues against. The admin editor and Publish use the live list, a local draft uses the list captured into its fact packet, and an episode's first Publish freezes it as the team snapshot.
_Avoid_: studio teams (ambiguous between the live list and a frozen one)

**Team snapshot**:
The frozen studio team list (current identity, owners and colours) for every active franchise, stored on the episode when it's published. The episode's team cues resolve against it, so later renames, abbreviations and logos leave the episode alone, even when it is republished. Episodes published before team snapshots have none and follow the live list until their next publish stores one.
_Avoid_: team list (when you mean the frozen set)

**Stats season**:
The one completed season an episode's player cards quote: the season before the episode's, or the earlier one its `stats:` key names. Never a player's latest row.
_Avoid_: last season (in code), most recent season

**Timeline**:
A script compiled to absolute show times: when every word, mouth flap, pose, monitor cut, camera shot and sound happens.

**Spoken form**:
How the voice and timing read a word of dialogue: the word itself, or for one with digits, the number as a broadcaster says it ("1910-1911" is "nineteen-ten, nineteen-eleven"). The speech plate always shows the word as written.
_Avoid_: pronunciation (that's Don's name flubs)

**Show time**:
The episode's own clock, in milliseconds from the start of the intro. The intro always runs at 1×; speed applies to the segment only.

**Jump**:
A change of show time that skips the moments between: a seek, a scrub, a line skip, or a replay from the end. The studio cuts straight to the frame a jump lands on.
_Avoid_: cut (that's the monitor changing graphic)

**Intro**:
The first six seconds of show time, when the bumper and theme play.

**Segment**:
The part of the show after the intro, where the hosts talk. As a length, it is the runtime minus the intro. Only the production tools (the editor's readout, the local draft report) show it.

**Runtime**:
Show time at normal speed from the start of the intro to the end of the last line: what the player clock shows. It is the only length viewers see, and the one stored with each episode.
_Avoid_: duration, length (unqualified)

**Label**:
An episode's slot on the schedule: "Pilot" for the pilot, otherwise "Week N" from the script's week, otherwise none.
_Avoid_: slot label, week label

**Opening picture**:
What the studio shows before the first play: the set as the segment begins, from the cues ahead of the first line or reaction.
_Avoid_: poster frame

**Opening wardrobe**:
The wardrobe Don is in as his first line of an episode starts (the episode's first line if he has none). The title card, bumper, closing card, home page studio, episode share card and episode link preview draw him in it, so a later change stays a reveal.
_Avoid_: episode suit, cover wardrobe

**Host**:
Don or Ron, a character who sits at the desk and has one or more wardrobes.

**Wardrobe**:
One outfit a host can be drawn in, such as Don's normal floral suit, Halloween or Remembrance Day. Normal is the default; a script picks another by prefixing its gestures (`remembrance-point`).
_Avoid_: suit, outfit, costume

**Action**:
What a host physically does at the desk, such as rest, point, stare or pound, with no wardrobe attached.
_Avoid_: move

**Gesture**:
An action in a wardrobe, as a script writes it: `halloween-point`, or plain `point` for the normal wardrobe.
_Avoid_: pose (when you mean what the script asks for)

**Pose**:
One drawn image of a host in a wardrobe, with the mouth closed or open. A talking gesture has two poses; the rest have one.
_Avoid_: gesture (when you mean the image), frame

**Lapel**:
The pin both hosts wear over the heart, such as the Remembrance poppy, or none. An episode's lapel holds for the whole show except inside a flashback that sets its own.
_Avoid_: pin, badge

**Flashback**:
A block of a script that replays a few lines from a past episode, with Don's wardrobe and the lapel from that week, before the studio returns to the present.
_Avoid_: callback (a line that refers back without replaying it), replay, rewind

**Flashback snapshot**:
The team snapshot and player snapshot of the past episode a flashback copies its lines from, frozen onto the episode that flashes back when it is published. The flashback's monitor cuts resolve against it, so they show that week's teams and players as they aired.
_Avoid_: source snapshot, snapshot (alone)

## Sharing

**Share card**:
A portrait image of a player, team, season, player comparison, head-to-head, draft steal, award winner or episode that a visitor saves or posts from its page.
_Avoid_: share image, card (unqualified)

**Link preview**:
The landscape image a chat app or social site shows when someone posts a page's link. Player, team, season and episode pages have their own; every other page has the site-wide preview.
_Avoid_: OG image, social card, unfurl image

**Site-wide preview**:
The one link preview for every page that has none of its own.
_Avoid_: default image, fallback preview
