# Testing seams

The testing seams this repo has agreed to. Read this file before you plan or write a test.

- A test file goes only under a path a seam entry below lists. The pre-push hook rejects a push that adds a test file anywhere else. When no listed testing seam can observe a behaviour, stop and report it.
- A seam entry is added only when a ticket or fix spec carries it, in the same change as the first tests under its path.

## Format

The test file patterns line comes once, before the first seam entry. It starts with `Test file patterns:` and gives each pattern in backticks, separated by spaces, as in ``Test file patterns: `*.test.ts` `test_*.py` ``. A repo lists one pattern for each kind of test file it has. A pattern is a shell glob matched against a file's name, not its path.

Each seam entry opens with a `##` heading and has six fields. Each field is a bullet that starts with the field's name and a colon, in this order:

1. Module: the module, in glossary terms.
2. Interface: the interface a test calls.
3. Path: the directory its test files live under, in backticks, relative to the repo root and ending in `/`, as in ``- Path: `tests/` ``.
4. Covers: what a test there covers.
5. Misses: what a test there misses.
6. Seam builder: the shared setup its tests use.

The hook reads the test file patterns line and the path lines, so those keep the exact form above. The other fields are prose. A malformed line of either kind makes the hook reject every push until someone fixes it.

A seam exception is a seam entry like any other. Its Covers field states the narrow reason it earns tests of its own.

The file lists testing seams only. Individual behaviours and tests belong in the tests.

Test file patterns: `*.test.ts` `*.test.mjs`

## Award vote

- Module: the award vote module.
- Interface: the operations `createAwardVote` returns (`prepare`, `openVoting`, `saveDraft`, `submitBallot`, `readOwnerBallot`, `score`, `void`, `publish`, and the rookie and rehearsal operations), over the disposable league with in-memory Fantrax, NHL and owner session ports.
- Path: `lib/award-vote/`
- Covers: an award vote from preparing to published winners: candidates, ballots, the ballot lock, tallies, void ballots, move value, GM of the Year, rehearsals and what the public reads show.
- Misses: the production binding's real Fantrax and NHL adapters, and the admin and ballot pages.
- Seam builder: `lib/award-vote/testing/award-vote-league.ts`.

## Calder rule

- Module: the award vote's Calder rule.
- Interface: `calderEligible`, called with an NHL player and a season year.
- Path: `lib/award-vote/`
- Covers: the Calder rule for each combination of age, NHL games and missing NHL data, since reaching each one through `prepare` takes an NHL player and a rookie review per combination.
- Misses: whether `prepare` applies the rule to the Teemu Trophy's candidates.
- Seam builder: `nhlPlayer` and `nhlSeason` from `lib/nhl/memory-nhl.ts`.

## Ballot candidate list

- Module: the ballot's candidate list.
- Interface: `listCandidates`, `candidateColumns`, `statLeaders` and `statValue`.
- Path: `lib/award-vote/`
- Covers: the columns a candidate list shows and how it sorts, which the ballot page works out in the browser and no award vote operation returns.
- Misses: which candidates `prepare` puts on a ballot.
- Seam builder: `lib/award-vote/testing/award-vote-league.ts`, for a prepared ballot award.

## Ballot save queue

- Module: the ballot page's draft save queue.
- Interface: `createBallotSaveQueue`, called with a save function.
- Path: `lib/award-vote/`
- Covers: the order and retry of draft saves in the browser, which runs beside the award vote module and under none of its operations.
- Misses: what `saveDraft` stores.
- Seam builder: none. Each test states its inputs inline.

## Pick'em

- Module: Pick'em.
- Interface: the operations `createPickem` returns (`savePickemPick`, `readWeek`, `readPickemLeaderboard`, `settle` and the who's-in read), run as the `/pickem` route over the disposable league with in-memory live season and owner session ports.
- Path: `lib/pickem/`
- Covers: Pick'em picks, the lock, Pick'em records, the Pick'em leaderboard, settling a week and the cached reads.
- Misses: the Pick'em page's components and its server actions.
- Seam builder: `lib/pickem/testing/pickem-league.ts`.

## Season sync

- Module: the season sync module.
- Interface: `createSeasonSync(...).run`, run as the morning cron's route over the disposable league with in-memory Fantrax and live season ports. Tests read the result through the site's readers.
- Path: `lib/season-sync/`
- Covers: what a run writes and what it leaves alone under ADR 0008: team season records, player seasons with games played and skater categories, weeks, regular-season games, playoff rounds and the automatic championship roster, and that it stops at a frozen season.
- Misses: the production binding's real Fantrax client, and the cron route's credentials.
- Seam builder: `lib/season-sync/testing/season-sync-league.ts`.

## Live season

- Module: the live season module.
- Interface: the six operations `createLiveSeason` returns (`getLiveSeason`, `getWeekScores`, `liveSeasonYear`, `refreshLiveSeason`, `scheduledRefresh`, `setWeekFinal`), over the in-memory source.
- Path: `lib/fantrax/`
- Covers: how the live season is put together: weeks and final weeks, playoff round names, current identity at read time, unmapped teams, the frozen season, what a section outage leaves showing, and what a caller that allows a stale season gets.
- Misses: everything the production source does: the saved snapshot's rows, the caches and the requests to Fantrax.
- Seam builder: `createMemorySource` in `lib/fantrax/memory-source.ts`, with its state built in each test.

## Live season production source

- Module: the live season's production source.
- Interface: the same six operations as exported by `lib/fantrax/live-season.ts`, over the disposable league and a fake Fantrax fetch.
- Path: `lib/fantrax/`
- Covers: what only the production source does, which the in-memory source replaces: the saved snapshot's stored rows, the guard against an older overlapping Fantrax refresh, the caches, one saved snapshot lookup per read, the saved snapshot going stale after a day, a finished week's scores being fetched after its end, and the website reads a stale season uses.
- Misses: how the live season is put together, which the Live season entry covers.
- Seam builder: `lib/fantrax/testing/fake-fantrax.ts` with the disposable league.

## Fantrax refresh routes

- Module: the Fantrax refresh's routes.
- Interface: `GET` of the Fantrax cron route and `POST` of the revalidate route.
- Path: `lib/fantrax/`
- Covers: what only the routes do, which no live season operation shows: credentials, skipped slots, the report body, settling Pick'em after every outcome, and the order the caches expire in.
- Misses: what a Fantrax refresh captures.
- Seam builder: `lib/fantrax/testing/fake-fantrax.ts` with the disposable league.

## Fantrax refresh schedule

- Module: the Fantrax refresh's schedule.
- Interface: `scheduledRefreshTime`, called with a UTC slot and a date.
- Path: `lib/fantrax/`
- Covers: which UTC cron slots are the evening and overnight refreshes in summer, in winter and on both clock-change days, and that none can arrive before its time, since every scheduled slot sent through the cron route runs a whole Fantrax refresh.
- Misses: whether the cron route skips the other slots.
- Seam builder: none. Each test states its inputs inline.

## Live season import rule

- Module: the lint rule that keeps the in-memory live season out of production code.
- Interface: ESLint's `lintText`, run on sample sources as if they sat at given paths.
- Path: `lib/fantrax/`
- Covers: that only tests and test helpers may import the in-memory live season, a rule about imports that no live season operation can observe.
- Misses: any live season behaviour.
- Seam builder: none. Each test states its inputs inline.

## Fantrax adapter

- Module: the Fantrax adapter's client.
- Interface: the methods `createFantraxClient(fetcher)` returns, with a fetcher that serves recorded responses.
- Path: `lib/fantrax/`
- Covers: how each Fantrax response becomes league info, standings, player tables, scoring leaders and roster stats in season years and bare Player IDs, which malformed responses and Fantrax errors the client rejects, and which requests carry the API key.
- Misses: what Fantrax sends today, and the `seasonCode` and `onPage` options that only the export scripts use.
- Seam builder: `lib/fantrax/testing/fake-fantrax.ts`, serving the recorded responses in `lib/fantrax/fixtures/`.

## Fantrax ranged stats

- Module: the Fantrax adapter's ranged stats reader.
- Interface: `loadRangedSkaters`, `loadRangedGoalies`, `loadRangedPoints`, their page readers and `findByDateSeasonCode`.
- Path: `lib/fantrax/`
- Covers: stats between two dates, which the award vote's production binding reads beside the client, since the client has no ranged method.
- Misses: how move value uses them, which the award vote tests with an in-memory Fantrax.
- Seam builder: `lib/fantrax/testing/fake-fantrax.ts`, serving the recorded responses in `lib/fantrax/fixtures/`.

## Fantrax links

- Module: the site's links to Fantrax.
- Interface: `fantraxLeagueUrl` and `fantraxMatchupUrl`.
- Path: `lib/fantrax/`
- Covers: the Fantrax URLs for a league and a matchup, which pages and one component build and no tested module reaches.
- Misses: where a page shows them.
- Seam builder: none. Each test states its inputs inline.

## NHL module

- Module: the NHL module.
- Interface: what `createNhl({fetcher})` returns (`identify`, the profile reads and games before a date) and `ageOn`, with a fetcher that serves recorded NHL responses.
- Path: `lib/nhl/`
- Covers: the NHL identity for a Player ID, a player's NHL seasons keyed by season year, and what a timeout or an outage returns.
- Misses: what the NHL sends today.
- Seam builder: the recorded NHL responses in `lib/nhl/fixtures/`.

## In-memory NHL adapter

- Module: the NHL module's in-memory adapter.
- Interface: `createMemoryNhl`, `memoryNhlState`, `nhlPlayer` and `nhlSeason`.
- Path: `lib/nhl/`
- Covers: the controls other modules' tests rely on and the real adapter doesn't have: copies on read, a failure for one player, an outage and the read logs.
- Misses: the NHL identity rule, which the NHL module entry covers.
- Seam builder: none. Each test states its inputs inline.

## Owner session

- Module: the owner session module.
- Interface: the operations `createOwnerSession` returns (the action preamble, `signIn`, `signOut`, `claimTeam`, `saveTeam`, `saveBranding`, `headerAnswer`), over in-memory identity, storage and request ports and the disposable league.
- Path: `lib/owner/`
- Covers: an owner session from signing in or claiming a team to signing out, what each actor may save, the rate limits and the session hint's answer.
- Misses: Firebase Auth, the owner pages and their server actions.
- Seam builder: `lib/owner/memory-ports.ts` with the disposable league.

## Owner invitations and claim statements

- Module: the owner session's SQL statements.
- Interface: `issueInviteQuery`, `claimTeamQuery` and `rateLimitQuery`, with `invitation`, `hashCode` and `teamName`.
- Path: `lib/owner/`
- Covers: issuing invitations, which a server action does and no owner session operation does, and what only the statements enforce, such as one of two concurrent claims winning.
- Misses: signing in, sessions and what a claim does after the statement.
- Seam builder: the disposable league.

## Owner team reads

- Module: the owner team reads.
- Interface: `getOwnedTeam`, `getManagedTeam` and `getManagedTeams`.
- Path: `lib/owner/`
- Covers: the team reads the admin and owner pages call directly, outside the owner session's operations.
- Misses: who may edit a team.
- Seam builder: the disposable league.

## Owner navigation watcher

- Module: the header's owner navigation watcher.
- Interface: `watchOwnerNavigation` and `refreshOwnerNavigation`, over a fake window and document.
- Path: `lib/owner/`
- Covers: the browser half of the session hint in ADR 0003: when the header asks who the visitor is. Nothing tested sits above it.
- Misses: what the server answers.
- Seam builder: none. Each test states its inputs inline.

## Firebase Auth load check

- Module: the owner session's Firebase Auth adapter.
- Interface: a Node subprocess that requires `firebase-admin/auth`.
- Path: `lib/owner/`
- Covers: that the real Firebase Auth adapter loads in the production runtime, which every other test replaces with in-memory ports.
- Misses: anything Firebase Auth does once loaded.
- Seam builder: none. Each test states its inputs inline.

## Team colours

- Module: team branding's colour parser.
- Interface: `parseTeamColours`.
- Path: `lib/owner/`
- Covers: every malformed colour value, each franchise's signature treatment and every row of the checked-in team branding seed, a table too wide to send through `saveBranding` one save at a time.
- Misses: who may save team colours.
- Seam builder: none. Each test states its inputs inline.

## Admin sign-in

- Module: admin sign-in.
- Interface: `attemptAdminLogin`, `checkCredentials`, `isAdminLoginAllowed`, `recordAdminLoginFailure` and `safeAdminNext`.
- Path: `lib/admin/`
- Covers: the admin's credentials check, the limit on failed sign-ins and where a sign-in may redirect.
- Misses: the admin pages.
- Seam builder: the disposable league.

## Curated edits

- Module: the curated edit module.
- Interface: `saveRoster`, `saveAwards`, `saveMatchup`, `saveTeamIdentity` and `saveTeamBranding`, run as a route over the disposable league. Tests read the result through the site's cached readers.
- Path: `lib/data/`
- Covers: what each curated edit checks, writes, refreshes and expires, and what each actor may change.
- Misses: the admin and owner forms that call it.
- Seam builder: the disposable league. Each test file writes its own seed.

## Award archive

- Module: the award archive.
- Interface: `winners`, `listed`, `franchiseHonors`, `playerHonors`, the season awards read, and `GET` of the two `/api/awards` routes, over the disposable league.
- Path: `lib/data/`
- Covers: award winners, released and listed awards, the Prime Minister's Trophy rule and what a trophy case holds.
- Misses: the award pages.
- Seam builder: the disposable league. Each test file writes its own seed.

## Season archive

- Module: the season archive.
- Interface: `getSeasonArchive` and `getBannerSeasons`, over the disposable league.
- Path: `lib/data/`
- Covers: the published seasons, the latest season and the current season as the database has them, with each champion taken from the playoff results.
- Misses: a season's label text.
- Seam builder: the disposable league.

## Current and season identity

- Module: the identity views of ADR 0001.
- Interface: the site's readers that show a franchise (league, search, history, lottery, owner teams, the live season and the studio team list) and `clubName`, over the disposable league.
- Path: `lib/data/`
- Covers: that a rename or a new logo shows the same current identity on every current-team surface, while history keeps each season identity.
- Misses: the curated edit that makes the rename, which the Curated edits entry covers.
- Seam builder: the disposable league. The test file writes its own seed.

## Episode

- Module: the episode module.
- Interface: `episodeFrom(script, {teams})`, with the timeline readers `frameAt`, `frameSignature` and `spokenWords` on the episode's timeline.
- Path: `lib/coachs-corner/`
- Covers: everything a surface gets from a script: meta, diagnostics, the timeline, audio cues, the opening picture, the opening wardrobe, the label, player refs and flashbacks.
- Misses: playback over show time, and how the studio draws a frame.
- Seam builder: none. Each test states its inputs inline.

## Spoken form

- Module: the episode module's spoken form.
- Interface: `spokenForm`, called with one written word.
- Path: `lib/coachs-corner/`
- Covers: the spoken form of about 80 written numbers, including inputs that can't be written as a line of dialogue, such as an empty word.
- Misses: how a spoken form changes a line's timing.
- Seam builder: none. Each test states its inputs inline.

## Episode link metadata

- Module: the episode page's metadata.
- Interface: `episodeMetadata`, called with a stored episode and its pull quote.
- Path: `lib/coachs-corner/`
- Covers: the title and description of an episode's page, built from the stored row, which `episodeFrom` doesn't return.
- Misses: the episode link preview's image.
- Seam builder: none. Each test states its inputs inline.

## Show playback

- Module: show playback.
- Interface: the transport `createTransport(timeline, audioCues)` returns (`play`, `tick`, `seek`, `setSpeed`, `pause`), with `shownFrame`.
- Path: `lib/coachs-corner/`
- Covers: show time advancing at each speed, the intro holding at 1x, jumps, and which audio cues a tick or a seek fires.
- Misses: how the studio draws the frame it lands on.
- Seam builder: none. Each test states its inputs inline.

## Flashback look

- Module: the studio's flashback look.
- Interface: `flashbackLook`, called with a frame's flashback and whether playback jumped or cut.
- Path: `lib/coachs-corner/`
- Covers: how the studio dresses a flashback frame after a jump or a cut. The transport reports the jump and doesn't return the look, and only the rendered studio sits above it.
- Misses: the transport's show time.
- Seam builder: none. Each test states its inputs inline.

## Show audio

- Module: show audio.
- Interface: what `createShowAudio` returns, over a fake `AudioContext` and fetch.
- Path: `lib/coachs-corner/`
- Covers: loading, scheduling and stopping the show's sounds as playback starts, pauses, jumps and ends.
- Misses: what a browser's audio output sounds like.
- Seam builder: none. Each test states its inputs inline.

## Robot voice

- Module: show audio's robot voice.
- Interface: `robotSyllable`, called with a voice cue and a rate.
- Path: `lib/coachs-corner/`
- Covers: a syllable's pitch and length for every voice cue at each speed, which show audio exposes only as values scheduled on the fake `AudioContext`.
- Misses: when show audio plays a syllable.
- Seam builder: none. Each test states its inputs inline.

## Cast

- Module: the cast.
- Interface: `CAST`, `CHARACTERS`, `WARDROBES` and `allArt`, checked against the art manifest and the media list.
- Path: `lib/coachs-corner/`
- Covers: that every host, wardrobe and action has its pose art, as ADR 0002 requires.
- Misses: how a pose is drawn.
- Seam builder: none. Each test states its inputs inline.

## Host artwork

- Module: the host artwork component.
- Interface: `HostArtwork`, rendered to static markup.
- Path: `lib/coachs-corner/`
- Covers: the markup for a pose and a lapel, which the cast names and doesn't draw.
- Misses: the studio around the host.
- Seam builder: none. Each test states its inputs inline.

## Cast owns host art

- Module: the rule that only the cast names host art, from ADR 0002.
- Interface: a scan of every source file under `app`, `assets`, `components`, `lib` and `scripts`.
- Path: `lib/coachs-corner/`
- Covers: that no file outside the cast names a host art file, a rule about the repo that no call can observe.
- Misses: any behaviour of the show.
- Seam builder: none. Each test states its inputs inline.

## Coach's Corner media

- Module: Coach's Corner's media assets.
- Interface: `generateAssets`, `artUrl`, `mediaUrl` and `THEME_URL`.
- Path: `lib/coachs-corner/`
- Covers: the asset build step and the URLs it serves art and sound from, which run at build time beside the cast.
- Misses: which art an episode uses.
- Seam builder: none. Each test states its inputs inline.

## Player snapshot

- Module: the player snapshot.
- Interface: `playerSnapshot`, `snapshotMessage` and `noNhl`, over the disposable league and the in-memory NHL adapter.
- Path: `lib/coachs-corner/`
- Covers: which players and stats a player snapshot holds for a stats season, how namesakes resolve, headshots through the NHL identity, and each diagnostic's wording.
- Misses: that Publish stores the player snapshot, which the Episode publishing entry covers.
- Seam builder: the disposable league with `createMemoryNhl`.

## Team cues

- Module: the studio team list's cue resolution.
- Interface: `resolveTeams`, `findTeam`, `findPlayer`, `teamDiagnostics` and `snapshotsFor`.
- Path: `lib/coachs-corner/`
- Covers: which team a team cue matches, the errors for an unknown or ambiguous cue, and which snapshots a flashback's cues read.
- Misses: that Publish refuses a bad cue, which the Episode publishing entry covers.
- Seam builder: none. Each test states its inputs inline.

## Seen-episode badge

- Module: the seen-episode badge.
- Interface: `markEpisodeSeen`, `hasSeenEpisode` and `subscribeToSeenEpisodes`, over a fake window.
- Path: `lib/coachs-corner/`
- Covers: which episodes a browser has seen, and who hears when that changes.
- Misses: where the badge shows.
- Seam builder: none. Each test states its inputs inline.

## Episode publishing

- Module: episode publishing.
- Interface: `saveEpisodeRecord`, `unpublishEpisodeRecord`, `publicationEffects`, `verifyEpisodeSummaries` and the cached episode readers, over the disposable league.
- Path: `lib/data/`
- Covers: what Publish and Update refuse and store: the player snapshot, the team snapshot and flashback snapshots under ADRs 0012 and 0013, one published episode a week, what the readers then show and which pages expire.
- Misses: the admin editor.
- Seam builder: the disposable league. The test file writes its own seed.

## Coach's Corner production

- Module: Coach's Corner production.
- Interface: the `npm run coachs:*` commands `prepare`, `facts` and `stats`, run as a subprocess.
- Path: `lib/coachs-corner/production/`
- Covers: the commands' argument rules, which files they write, back up and leave alone, and the studio team list they read from the database.
- Misses: any case that needs its own Fantrax responses or clock.
- Seam builder: the disposable league served over a local SQL endpoint, with a fetch preload, in `production-cli.test.ts`.

## Fact packet

- Module: Coach's Corner production's fact packet.
- Interface: `captureFacts`, `selectRecapPeriod`, `parseFactPacket`, `referencePacket`, `withStudioTeams` and `lookupFeaturedPlayer`.
- Path: `lib/coachs-corner/production/`
- Covers: what a fact packet holds for each Fantrax state and recap period, since each case through the CLI costs a subprocess, a served database and a fetch preload.
- Misses: which files the commands write.
- Seam builder: none. Each test states its inputs inline.

## Local drafts

- Module: Coach's Corner production's local drafts.
- Interface: `checkDraft`, `loadLocalDraft`, `listLocalDrafts`, `readDraftFile`, `withStatsSeason` and `localPreviewAllowed`.
- Path: `lib/coachs-corner/production/`
- Covers: the draft check's diagnostics and the local preview's gate, which the local preview pages call as well as the CLI and which the CLI reaches only by subprocess.
- Misses: the commands' argument rules.
- Seam builder: none. Each test states its inputs inline.

## Archived stats capture

- Module: Coach's Corner production's archived stats capture.
- Interface: `captureArchivedStats`, over the disposable league.
- Path: `lib/coachs-corner/production/`
- Covers: that a database failure during a capture leaves the saved evidence alone, a failure that is hard to cause through the CLI's served database.
- Misses: the `stats` command's arguments.
- Seam builder: the disposable league.

## Share cards

- Module: the share card model.
- Interface: the card builders (`playerShareCard`, `teamShareCard`, `seasonShareCard`, `comparisonShareCard`, `teamComparisonShareCard`, `stealShareCard`, `awardShareCard`, `episodeShareCard`) and `shareUrl`.
- Path: `lib/share/`
- Covers: what each share card says and links to.
- Misses: the pixels the renderer draws.
- Seam builder: none. Each test states its inputs inline.

## Share card renderer

- Module: the share card renderer.
- Interface: `renderShareCard`, over a fake document and canvas.
- Path: `lib/share/`
- Covers: what the browser renderer does when a font fails or stalls, artwork is missing or the canvas export fails, which a card builder can't see.
- Misses: what a card says.
- Seam builder: none. Each test states its inputs inline.

## Link previews

- Module: link previews.
- Interface: `renderLinkPreview`, `renderEpisodePreview` and `renderSitePreview`.
- Path: `lib/share/`
- Covers: that each link preview and the site-wide preview is a PNG of the right size, drawn for its player, team, season or episode.
- Misses: the routes that serve them, and how a chat app shows them.
- Seam builder: none. Each test states its inputs inline.

## Lottery

- Module: the lottery.
- Interface: `admin.saveLottery`, `admin.cancelLottery` and `getPublicLottery`, over the disposable league.
- Path: `lib/lottery/`
- Covers: creating, editing and cancelling a lottery, its version and deadline guards, one draw under concurrent reads and what the public read shows.
- Misses: which team a draw picks, since the public read chooses its own random number.
- Seam builder: the disposable league. The test file writes its own seed.

## Lottery model

- Module: the lottery's model.
- Interface: `validateEntries`, `pickWinner`, `draftOrder`, `publicLottery`, `easternToIso` and `navVisible`.
- Path: `lib/lottery/`
- Covers: the weighted draw for a given random number, a lottery's phase at a given time and Eastern time conversion, none of which the public read lets a test steer.
- Misses: what the database enforces.
- Seam builder: none. Each test states its inputs inline.

## Lottery polling

- Module: the lottery page's polling.
- Interface: `watchLottery`, over a fake document, window and timers.
- Path: `lib/lottery/`
- Covers: when the lottery page polls and stops polling in the browser. Nothing tested sits above it.
- Misses: what the public read returns.
- Seam builder: none. Each test states its inputs inline.

## Keepers

- Module: the keepers model.
- Interface: `validateKeepers`, `refreshedSelection`, `remainingKeeperAllowance`, `submissionStatus`, `keepersOpen`, `rosterFingerprint` and `keeperPosition`.
- Path: `lib/keepers/`
- Covers: the keeper rules the server actions and the browser editor share: limits, allowances, rookies and when keepers are open.
- Misses: what the database enforces when a selection is saved.
- Seam builder: none. Each test states its inputs inline.

## Keeper statements

- Module: the keepers' SQL statements.
- Interface: `keeperSubmissionQuery`, `saveKeepersQuery` and `reviewRookieQuery`, over the disposable league.
- Path: `lib/keepers/`
- Covers: what only the statements enforce: ownership, concurrent edits, the deadline on the database clock and rookie decisions that last.
- Misses: the keeper rules.
- Seam builder: the disposable league.

## Keeper NHL enrichment

- Module: the keepers' NHL enrichment.
- Interface: `keeperEnrichment`, over the disposable league and the in-memory NHL adapter.
- Path: `lib/keepers/`
- Covers: the NHL facts added to a keeper roster, which the keepers model takes as input and doesn't fetch.
- Misses: the keeper rules.
- Seam builder: the disposable league with `createMemoryNhl`.

## Keepers switch

- Module: the keepers' server actions.
- Interface: `saveKeeperSelection`, `refreshKeeperRoster` and `reviewRookie`.
- Path: `lib/keepers/`
- Covers: that every keepers action refuses while keepers are switched off, which is all an action does today.
- Misses: everything an action does once keepers are on.
- Seam builder: none. Each test states its inputs inline.

## Record book

- Module: the record book's model.
- Interface: `buildRecords`, `buildChases`, `longestRun`, `matchupFormat`, `matchupFormats` and `rankEntries`.
- Path: `lib/records/`
- Covers: which records and chases a record source gives, and a week's matchup format.
- Misses: the database read behind `getRecordBook`.
- Seam builder: none. Each test states its inputs inline.

## Record book filters

- Module: the record book's filters.
- Interface: `parseRecordFilter` and `recordFilterQuery`.
- Path: `lib/records/`
- Covers: which filter an address names, and that each filter has one query.
- Misses: the record book page and `/api/records`, which `npm run test:routes:production` requests.
- Seam builder: none. Each test states its inputs inline.

## Bundled skater categories

- Module: the record book's bundled skater categories.
- Interface: `PLAYER_STATS`, checked against the checked-in history file.
- Path: `lib/records/`
- Covers: that the bundled skater categories match the checked-in history file, a check of data that no record changes with.
- Misses: any record.
- Seam builder: none. Each test states its inputs inline.

## Season links

- Module: the season links component.
- Interface: `SeasonLinks`, rendered to static markup.
- Path: `lib/records/`
- Covers: the links a record's seasons render as, which the model returns as data and doesn't draw.
- Misses: the record book page around them.
- Seam builder: none. Each test states its inputs inline.

## Draft hindsight

- Module: the draft class's hindsight.
- Interface: `rankDraft`, `redraftBoard`, `draftRegrets`, `laterAlternatives` and `topSteals`.
- Path: `lib/draft/`
- Covers: the re-draft board, steals and regrets for a set of draft selections.
- Misses: the database read that supplies the selections.
- Seam builder: none. Each test states its inputs inline.

## Draft regret rule

- Module: the draft class's regret rule.
- Interface: `draftRegretEligible`.
- Path: `lib/draft/`
- Covers: who can be a draft regret for each combination of age, position, prior NHL games and stale draft facts, a table that sits under a database read no test calls.
- Misses: how regrets are ranked.
- Seam builder: none. Each test states its inputs inline.

## Rivalries

- Module: the rivalries model.
- Interface: `pairSummary`, `directAssets` and `roundLabel`.
- Path: `lib/rivalries/`
- Covers: a pair of franchises' head-to-head summary, the assets they traded directly and a playoff round's label.
- Misses: the database read behind the Compare teams page.
- Seam builder: none. Each test states its inputs inline.

## Compact rivalry history

- Module: the rivalries' compact history, which the Compare teams page sends to the browser.
- Interface: `compactHistory`, called with the full rivalry history, and `pairHistory`, called with its result and two franchises. Tests compare `pairSummary` and `directAssets` over the pair's history with the same calls over the full history.
- Path: `lib/rivalries/`
- Covers: that every pair of franchises keeps its games, season identity names, shared seasons and trades through the compact form.
- Misses: the Compare teams page's components, its cache and its size, which `npm run test:routes:production` checks against a production build for the cache only.
- Seam builder: none. Tests use the checked-in regular-season history and state playoff games and trades inline.

## Player comparison

- Module: player comparison.
- Interface: `parseComparison`, `comparisonHref`, `teamComparisonHref`, `teamComparisonState`, `comparisonChart` and `loadComparisonProfiles`.
- Path: `lib/compare/`
- Covers: a comparison's URL state, its chart and how it loads profiles.
- Misses: the comparison page's components.
- Seam builder: none. Each test states its inputs inline.

## Search

- Module: the search model.
- Interface: `searchDirectory`, `parseSearch`, `normalizeSearch` and `searchHref`.
- Path: `lib/search/`
- Covers: which entries a query finds and how a search is written into a URL.
- Misses: the database read that builds the directory.
- Seam builder: none. Each test states its inputs inline.

## Season import

- Module: the season import module.
- Interface: `importSeasons(input)` with `readLegacySeeds`, over the disposable league and the fixture league. Tests read the result from the tables and through the site's readers.
- Path: `scripts/db/lib/`
- Covers: what a season import replaces and what it keeps, that it is one transaction under ADR 0004, opening the live season, bracket corrections, games played and the season status it prints.
- Misses: the `db:import` command's arguments and its migration step.
- Seam builder: the season import seam builder beside the tests, which runs `importSeasons` over the fixture league in `scripts/db/lib/season-import-fixture/`.

## History import

- Module: the season import's history import.
- Interface: `writeHistory`, `resolvePlayer`, `groupAssets` and `exportDate`.
- Path: `scripts/db/lib/`
- Covers: transaction CSV cases, such as export timestamps, namesakes and three-team trades, since each one through `importSeasons` needs its own folder of CSVs.
- Misses: what the rest of a season import does around the history.
- Seam builder: the disposable league.

## Draft facts loader

- Module: the season import's draft facts loader.
- Interface: `draftFactsLoader`, `importFetcher`, `importNhl` and `enrichDraftDevelopment`.
- Path: `scripts/db/lib/`
- Covers: the real loader behind the season import's `loadDraftFacts` port, which season import tests replace with a stub: request pacing, rate-limit waits, the file cache and rejected NHL answers.
- Misses: what a season import does with the facts.
- Seam builder: the disposable league with `createMemoryNhl`.

## Migrations

- Module: the database migrations.
- Interface: `disposableLeague(t, {migrateThrough})`, a seed, `migrateRest()`, then the rows.
- Path: `scripts/db/lib/`
- Covers: that a migration carries the rows it finds into their new shape.
- Misses: anything the site does with the migrated rows.
- Seam builder: the disposable league.

## Games played export

- Module: the games played export.
- Interface: `matchGamesPlayed` and `readGamesPlayedHistory`, with the checked-in games played history file.
- Path: `scripts/db/lib/`
- Covers: how the export matches Fantrax rows to players, and that the checked-in history file reads cleanly.
- Misses: the games played a season import or a season sync stores.
- Seam builder: none. Each test states its inputs inline.

## Playoff goalie scores

- Module: the playoff goalie score reconstruction.
- Interface: `removeExtraGoalieStarts`, with the checked-in playoff goalie audit.
- Path: `scripts/db/lib/`
- Covers: which goalie starts a playoff score drops.
- Misses: the correction script that writes the scores.
- Seam builder: none. Each test states its inputs inline.

## Disposable league

- Module: the disposable league, the tests' database.
- Interface: `disposableLeague(t, options)`, and the app's `cached`, `rows` and `writeInOrder` through it.
- Path: `lib/testing/`
- Covers: that the disposable league runs the app's reads, writes and cache the way production does, and that no test builds a database of its own.
- Misses: any behaviour of the site.
- Seam builder: none. Each test states its inputs inline.

## Branch-name hook

- Module: the branch-name hook.
- Interface: `rejectedBranches`, and `scripts/git/branch-name.mjs` run as a subprocess.
- Path: `scripts/git/`
- Covers: which branch names a push is refused for.
- Misses: git's own hook wiring.
- Seam builder: none. Each test states its inputs inline.

## No loading boundary above notFound

- Module: the rule that no `loading.tsx` sits at or above a route whose page calls `notFound()`.
- Interface: a scan of every `page.*` and `loading.*` file under `app/`.
- Path: `scripts/`
- Covers: that no future loading boundary wraps a `notFound()` caller in a Suspense boundary that commits HTTP 200 before `notFound()` runs, a rule about the route tree that unit tests cannot observe.
- Misses: runtime status codes and ISR caching, which `npm run test:routes:production` checks against a production build.
- Seam builder: none. The test scans `app/` directly.

## Not-found rewrites

- Module: the `afterFiles` rewrites in `next.config.ts` that send an unknown or malformed Player ID, franchise ID, season year, award, episode slug or matchup record's game ID to the 404 page.
- Interface: the config's `rewrites()`, each compiled with Next's `buildCustomRoute` and then with a copy of Vercel's `afterFiles` transform.
- Path: `scripts/`
- Covers: which paths the rewrites send to the 404 page on Vercel, where an in-app navigation reaches them with an RSC suffix that `next start` never adds, so `npm run test:routes:production` can't see it.
- Misses: Vercel's real router and what the pages return, which `npm run test:routes:production` checks against a production build.
- Seam builder: none. Each test states its inputs inline.
