# Range Rat

Golf practice web app (rangeratapp.com). Solo founder and developer. Vite + React + TanStack Router, Supabase for auth and data, Stripe for Pro, deployed on Vercel from `main`.

## How to work in this repo

- Finish every change by merging it to `main` (open a PR, wait for the Vercel preview check to pass, merge). Don't leave work sitting on side branches.
- Before merging, run `npx tsc --noEmit` and `npm run build`. There is no test suite; check logic with a quick script when needed.
- Vercel preview links need a Vercel login (Deployment Protection), so the owner usually can't open them on a phone. The local dev server may also fail to start inside Claude sessions; say so instead of claiming a browser check.
- New Supabase tables made in the SQL Editor get no API grants on this project. Every new migration must `grant` what the app needs to `authenticated`, and to `service_role` if `api/delete-account.ts` (or another server route) touches the table. Without it, writes fail quietly and account deletion can break.
- No em dashes anywhere: code comments, commit messages, PR text, or replies.
- Only change what was asked. Don't refactor or reformat unrelated code.
- If the code disagrees with what the owner describes, stop and say so instead of guessing.

## Free vs Pro (verified 2026-10-29)

Pro is checked with `isPro` from `src/context/AuthContext.tsx` (reads `profiles.is_pro`, set by `api/stripe-webhook.ts`). Pages are gated with `<ProGate>` (`src/components/ProGate.tsx`); locked cards open `<ProModal>`.

- **Pro:** Random Practice (`/play`, `/play/solo`, `/play/game`), Combine retakes (free accounts get one finished Combine, `canStartCombine` in `src/lib/combineShare.ts`), Grid Game, Fairway Game, unlimited custom sessions (free keeps 1), round stat tiles and stat detail, per-round stats in Round History (blurred for free), Built for you sessions on Practice (the last logged round shapes the range session; putting-heavy rounds point to the Putting Green), practice balance (adds a skipped add-on), and the Pro plans (Scoring day, Ball striking, Pre-round, Play holes). Free accounts get a weekly taste of the last two, see Weekly free taste below.
- **Free:** Logging round stats (GIR, fairways, putts, up and downs). Free users only get one thing back from them: the locked Built for you line on Practice using their real number. Range practice on the Standard plan (Quick or Full, Control and Tee shots add-ons, Learning or Experienced cues, Tip pills, wedge targets from saved yardages), all putting modes, Chipping (Shot Mix, Distance Ladder, Up and Down), Round Warm Up, Closest to Pin, bag editor, club yardages, the `/yardages` on-course quick view (Home card), handicap updates, handicap trend chart, round history, all-time stats.
- Combine share link (2026-11-18): "Share my score" on results shares a score card image (drawn on the phone) and a `/challenge?...` link. The score travels in the link, so it is never labeled verified. `/challenge` is public; "Take the Combine" sends logged-out visitors to signup, logs `signup_referred` after the name step, and lands them on `/combine` when onboarding finishes. Shares log `combine_shared`. Head-to-head: "Take the Combine" keeps the challenger's score on the device (localStorage `rangeRat_challenge`, 30 days); the next finished Combine shows "You beat Jacob by 6" with Send it back, logs `challenge_completed`, and clears it.
- Yardages (2026-11-18): the quick view is free. Print card (3 x 5 in yardage book layout, `window.print`) is free for everyone since 2026-12-02, with a "Made with Range Rat" line and the monogram at the bottom. Planned Pro yardage tools: club notes and the yardage walkthrough, with free users still able to enter yardages by hand.
- Saved generated sessions: free accounts are capped at 1 (`FREE_LIMIT` in `src/lib/favorites.ts`); Pro is unlimited.
- Custom sessions (My Sessions builder, 2026-12-02): free accounts can build and keep 1 (`FREE_CUSTOM_LIMIT` in `src/lib/favorites.ts`), checked on the New Session button and again at save in `/custom-session`; Pro is unlimited. Accounts that already have more (for example after leaving Pro) keep and run them.
- Weekly free taste (2026-12-02, `src/lib/freeTaste.ts`): weeks start Monday midnight Eastern (`weekKey`). Free accounts get one Built for you session a week (Built for you and practice balance both count); a finished range session with any Built for you block saves `bucket: "for-you"` on `sessions`, and `usedForYouThisWeek` reads that, so it holds across devices. Free accounts can also run one Pro plan all week, rotating Scoring day, Ball striking, Pre-round, Play holes from the week of 2026-11-30 (`freePlanThisWeek`), with a "Free this week" badge. No extra pop-ups: after the free session the Built for you card and done screen say it's back Monday.
- Promo codes: entered on Stripe's hosted checkout (`allow_promotion_codes: true` in `api/create-checkout-session.ts`). No in-app code field.
- `profiles.is_pro` can only be changed by the server: trigger `protect_is_pro` (`supabase-migration-protect-is-pro.sql`, run 2026-12-02) keeps it unchanged for app users. Pro gates in the app are otherwise UI only.
- Only `profiles.is_pro` is stored from Stripe; the customer is found by email. Deleting an account (`api/delete-account.ts`) cancels every live Stripe subscription for that email first, and keeps the account if Stripe fails.

## Stats tab and Start button (2026-12-10)

- Tabs: Home, Practice, center Start button, Test, Stats (`AppShell.tsx`). Profile is the avatar at the top right. Games has no tab: it opens from the Start sheet (Range games) and highlights Practice.
- Start sheet (`src/components/StartSheet.tsx`): Practice or Play. Practice asks "Where are you practicing?" with the same names as the Practice tab (`PRACTICE_AREAS` and `YOUR_SESSIONS` in `src/components/PracticeAreas.tsx`): Your usual, Driving Range (`/practice?open=range`), Putting Green (`?open=putting`), Chipping (`/chipping`), Your sessions (`?open=sessions`), then Take a test. Play: Log a round, Course or Sim (`/stats?log=1&where=sim`). No live tracking yet (January). Events: `start_sheet_choice`.
- Your usual (`src/lib/usual.ts`, localStorage `range-rat:usual`, runs via `/practice?usual=1`): the last range session started (favorite id, or plan kind and length). `useUsual` fills it from the latest finished range session when nothing is stored (sessions from before 2026-12-10 or another phone).
- Practice tab picker (2026-12-10): the three big area cards (Your usual row moved to Home on 2026-12-11), the navy Your sessions card, then Tools as small 2 by 2 tiles (Dial in, Range games, Warm up, Library for admins). Rule: a new feature gets a small tile first and earns a big card only if most golfers need it in week one.
- AppShell's safe area top padding sits on the sticky header, so the header covers the iPhone status bar while scrolling.
- Home: Practice and Play buttons (open the sheet), Resume, Your sessions card or first session, this week plus streak (opens `/stats?tab=calendar`), Finish your setup, Yardages, upgrade nudge. One-time "We moved things around" card for golfers with activity (localStorage `range-rat:nav-moved-seen`). Up next card removed.
- `/stats` (`src/routes/stats.tsx`, ranges in `src/lib/statsTime.ts`): four dashboard cards (Handicap, Streak, Rounds, Practice), tap one to chart it, one time filter (1M to All, default 3M) for the page; detail pills Rounds, Handicap, Tests, Misses, Calendar; All time strip. Log a round and Update index forms live here (`?log=1`, `?index=1`); old `/profile?log=1` redirects.
- Streak week row (2026-12-10): the Stats Streak card and Home's streak tile show this week as seven boxes (`WeekStrip` sizes `sm` and `xs`). Tapping Streak on Stats shows the month calendar (no time filter) instead of a chart, with a month line under it ("December: 412 balls · 7 practice days · 1 round", `ballsIn` prop, same ball count as the Practice card) and Share my month. The share image adds balls hit as a fourth stat. The Calendar pill stays.
- Free vs Pro on Stats: dashboard free. Latest course round stats are free (tiles, and the latest round in Round history); "vs last", stat detail and older rounds are Pro. Tests: latest score per test free, trends Pro (`ProgressSection` / `CustomTestProgress` from `tests.tsx`). Misses (tests plus Sim mode sessions): last session free, the pattern over the time range Pro. Locked parts show a blurred teaser with one line, tap opens `ProModal`.
- Profile keeps: name and HCP chip (opens Stats), Get started, Bag and yardages, Settings, Pro card, sign out.

## Consistency tests (2026-11-28)

- `/tests` is the Test tab in the bottom bar (Home, Practice, Test, Games, Profile). It holds the Combine card (Benchmark), the consistency tests, and Your progress (Combine trend plus test trends, Pro). Each test card has Run again with the last setup. Tests: Stock Club Test (30 balls, one club, pass 21), Distance Ladder (5 wedge rungs x 4 balls, pass 12), Fairway Finder (20 tee shots, pass 12). Engine and storage in `src/lib/tests.ts`, screen in `src/routes/tests.tsx`.
- Lengths: Stock 10/20/30, Ladder 10/20 (2 or 4 per rung), Fairway 10/20; default is the longest. Pass mark stays the same percentage (`passMark(def, balls)`). Length is saved as `total`; best and "vs last time" compare the same length only, trends use % in with hollow dots for short tests.
- Range mode: one tap per ball (In, Left, Right, Short, Long). Monitor mode: carry and offline per ball, classified by `classifyMonitorShot`, plus carry spread, bias and offline spread.
- Lobby (2026-12-06): four collapsed rows, one line each until tapped (`LobbyRow`, open rows kept in localStorage `range-rat:test-rows`): Your tests, Stock tests (two closed groups inside: Driving range and Putting, `SubRow`, same open list), Combines (Range Rat Combine and Putting Combine), Your progress.
- Stock Club Test target carry (2026-12-09): starts at the saved full swing carry, - / + move 1 yd, tap the number to type any yardage (`Stepper` with `typeable`).
- Stock Club Test setup shows the dispersion target (`DispersionTarget` in `DispersionCircle.tsx`) under the Window stepper, sized to the window.
- Share my score on Stock, Ladder and Fairway sends a `/take?...` link (`src/lib/testShare.ts`): the setup and score travel in the link (unverified). `/take` is public and shows the score card with the same setup; Take the test (or Sign up free to play) stores the setup in localStorage `range-rat:test-take` and starts it on `/tests?take=1` (through signup via `rememberTestTakeVisit`, referral source `test_take`). Range or monitor follows the taker's device. No result comparison. Logs `shared_test_started` with the test id.
- Free: take any test, results screen, last and best on each card, share. Pro: progress section (trend, carry spread trend, all-time miss pattern, history). Raised by paying user Hari (dispersion and distance consistency).
- Results save to `test_attempts` (`supabase-migration-test-attempts.sql`, with grants) plus a per-account localStorage copy; an unfinished test resumes from localStorage `range-rat:active-test`. Events: `test_started`, `test_completed`, `test_shared`. The old Putting Test Coming soon card is gone (replaced by Putting tests, 2026-12-06).
- Next: progressive targets, shareable weekly challenge, scored blocks in custom sessions, results feeding Built for you.

## Home layout (2026-11-28)

- Home is a dashboard, not a menu: greeting, Resume or first session card, this week stats, Finish your setup, one Up next card (`pickUpNext` in `src/lib/upNext.ts`: first test, retest after 7 days, otherwise today's practice), Quick tools (Yardages, and Log a round, which opens Profile's Log Round form via `/profile?log=1`), upgrade nudge.
- Discoverability pass (2026-12-02): the Practice area picker has a "Your sessions" row (a navy card like the Combine card since the runner batch) that opens Saved or My Sessions; Home's stats row and Streak tile show after any activity (rounds count), and "this week" uses the Monday Eastern week (`weekKey`). Profile order (2026-12-06): header (name, HCP chip that opens the handicap trend sheet, Pro badge), Get started (one line, tap to open), All-time strip (sessions, balls hit, tests, rounds), streak card with the golf calendar collapsed (`WeekStrip`, tap for the month), Progress row (Handicap trend sheet, Test progress, Putting), Bag and yardages, Rounds (Log a round, Update index, Pro stat tiles, Round history), Settings (Appearance, Practice emails), Pro card, sign out. Update index has a + toggle for plus handicaps.
- Round Warm Up is linked from the Practice tab's area picker ("Heading to the course?"). Random Practice lives on the Games tab; the Combine lives on the Test tab. Tabs highlight for their sub-screens (`also` in `AppShell.tsx`).

## Putting and chipping blocks, putting tests (2026-12-06)

- Builder: the Add block sheet starts with Full swing / Putting / Chipping (the Standard / Random switch sits under Full swing). Same flow, cards, scoring and runner; only the fields change. Putting: distance in feet (1 to 40, chips 3/6/10/20/30), break (Straight, Left to right, Right to left), Hit = holed or inside 3 ft. Chipping: club (bag clubs minus driver, woods, putter, plus Any), distance in yards (1 to 40), Hit = inside 3, 6 or 10 ft, or up and down. Stored as `short: { kind, dist, brk? }` on the block (`ShortSpec` in `drills.ts`, checked by `cleanShort` in `src/lib/shortGame.ts`); on these blocks `score.radius` is feet and `score.updown` marks up and down. Shared links and the library keep them. Short blocks don't count as range practice areas.
- Words live in `shortGame.ts`: `hitRule` ("Hit = holed"), `ruleTag`, `hitWord` (Made / Saved / Hit), `shortTitle` ("6 ft putt", saved as the block name in results), and `shortGuide` (the Why / Good box under the cue in the runner).
- Builder cap: `MAX_BLOCKS` (12) per session or test; Add block and Add again stop there with a toast.
- Library: "Short game" tag now reads Chipping (value stays `short-game`, no SQL). Save to library pre-ticks Putting / Chipping from the blocks (`suggestedSkills`).
- Stock putting (Practice, Putting Green): every station is a different putt with a break, nothing past 40 ft, most inside 25 ft, 2 sets per station (was 3). Station intro shows the break plus Why / Good (`stationGuide` in `putting.ts`).
- Putting tests (Test tab, free): Make Test (3/6/9 ft x 10, pass 8/5/3), Lag Test (20/30/40 ft x 10 inside 3 ft, pass 7/6/5), Pressure Test (circle drill, 10 in a row from 3 ft, a miss starts over; `score.streak`, saves best run as hits and `putts`). Putting Combine (Benchmark section): 30 putts 3 to 40 ft, score = putts that counted out of 100. All in `src/lib/puttingTests.ts`, run like built tests (`custom:<id>` in `test_attempts`, never count toward the free build limit). Trends are Pro through Your progress. Events: `test_started` / `test_completed` with `test: putt-make | putt-lag | putt-pressure | putt-combine`.

## Chipping (2026-11-28)

- `/chipping` (free), opened from the Practice area picker. Engine in `src/lib/chipping.ts`, screen in `src/routes/chipping.tsx`. Built around drop a few balls, chip, rake back: one tap per set ("how many finished inside the circle?"), never per ball. Skip logs a set as reps only.
- Modes: Shot Mix (bump and run, chip, rough, pitch, high and soft, optional bunker) and Distance Ladder (one club, 5 to 25 yds). 3 sets per shot, 2, 3 or 5 balls per set. Circles: 6 ft for chips, 10 ft for pitch, flop, bunker and the long ladder rung.
- Up and Down (chipping game): one ball, par 2 per hole, 9, 18 or unlimited holes (Finish anytime on unlimited; End saves finished holes), 1 to 4 players. Players pick any spot; each hole shows a suggestion from `UPDOWN_HOLES` (cycles past 9). With friends a tee flip picks who chooses hole 1, then the lowest score on a hole picks the next spot, and a tie keeps the same picker (`pickerFor`). A running scorecard stays on screen during play; tap a hole number to fix a score. Games tab card opens setup with one friend added (`/chipping?play=updown`). Only player 1 (the account holder) is saved: goal `chipping-updown` solo, `chipping-updown-h2h` with friends, `attempts` = holes played. Solo best compares rounds with the same hole count.
- Saves to `sessions` with `area: "chipping"`, goal `chipping-mix`, `chipping-ladder` or `chipping-updown`, `makes` = inside (or up and downs), `attempts` = scored balls (or holes). Results show last time per mode and the weakest shot. Active run in localStorage `range-rat:active-chipping`; it claims Home's Resume marker only when it is free. Events: `session_started` / `session_completed` with `area: "chipping"`, `game_started` / `game_completed` / `game_shared` with `game: "up_and_down"`.

## Range practice (redesigned 2026-11-08)

- Engine: `src/lib/practicePlan.ts`. A fixed list of block templates (club slot, balls, one-line cue, Tip detail) resolved against the user's bag. No stats are tracked in a session; finishing saves only balls hit and blocks done to `sessions` (Home's weekly ball count reads it).
- Runner: `src/components/BlockSessionView.tsx` (club, balls, one cue, Tip, Next/Back/End, screen wake lock). Active run is stored in localStorage `range-rat:active-session` under `run`.
- Saved favorites store blocks as `SessionDrill` rows (cue in `drillName`, tip in `description`); old generated favorites and Pro custom sessions open in the same runner.
- The old `generateSession` engine in `drills.ts` is no longer used by Practice; `/custom-session` and `recommendGoal` still use parts of that file.
- Plans: `PLANS` / `PLAN_BLOCKS` in `practicePlan.ts`. Standard is free; Pro plans are fixed block lists and ignore Built for you and balance.
- Play holes (Pro): warm-up and one wedge block, then a par 5, par 4 and par 3 played with 6 hole shots, 1 ball each (p5-tee, p5-iron, p5-wedge, p4-tee, p4-approach, p3-flag), matching shots to reach the green in regulation. The par 5 and par 4 tee shots also count as tee shot work for practice balance.
- Scoring day (reworked 2026-12-06): two warm-ups, then one block per club from 50 to 150 yds (`sc-50` short wedge half swing, `sc-75` gap wedge three-quarter, `sc-100` full wedge, `sc-9`, `sc-8`, `sc-7`), each with a target carry (`yards`) from saved yardages for that swing, clamped to 50 to 150, fallbacks 50/75/100/120/135/150. Not scored. Big buckets run the blocks again as laps (out to 150, back in to 50, `scoringLaps`) instead of splitting onto other clubs, so no club shows three blocks in a row.
- Practice balance: each finished session saves `practice_areas` (wedges, irons, control, tee-shots, holes) on `sessions`. `pickNeglected` flags tee shots or control once 3+ sessions have areas and one hasn't been hit in 14 days. The `practice_areas` column exists (`supabase-migration-practice-areas.sql`, run 2026-11-18); saves still fall back without it if it's ever missing.
- Total balls (2026-11-30): a Balls row on the Build tab (Plan, 30, 40, 60, 80, 100, 120, 150, or Other 20 to 200) rescales the plan so it adds up exactly (`scaleCounts` in `practicePlan.ts`). Warm-ups grow from 3 to at most 5 balls. No block goes over 12 balls: bigger blocks split into near even blocks, each with the next nearby club toward less loft (`nextClub`: unused clubs first within 3 steps, wedge work stays on wedges, woods only for tee shots). A split driver block's second block is "Tight fairway: driver or your safe club" on the longest non-driver club, with a Swap button in the runner (`altClub`). Free. Hidden for Play holes. Each new session starts on Plan; the total from the last session started is a blue "Last used" chip (builder prefs `lastBalls`). Raised by Pro user Jacob Kellogg, who hits 100 to 136 balls.
- Next (step 3): "Is it working?" progress card on Profile and miss-based cues.

## Simpler range screen and putting (2026-12-09)

- Build tab: title, plan chips, Built for you, Balls row, then one closed Adjust panel (Quick / Full, add-ons, Your level) with a one line summary, then the preview and Start.
- Wedge blocks: blocks from the `wedge` and `full-wedge` slots (warm-ups, `dist-2`, `sc-100`) carry `wedges` (the golfer's own PW, GW, SW, LW, each with its own cue, tip and target) and `wedgeGroup`. Preview and runner say "Wedge" with PW / GW / SW / LW chips; `pickWedge` in `practicePlan.ts` applies the pick to that block and later blocks in the same group (the three warm-ups). Needs 2+ wedges in the bag; split pieces drop it.
- Putting Green runner: tapping a number fills it and shows the set's ball boxes (green check holed, soft red X missed, "4 of 6 holed" or "inside 3 ft" on long stations) for a short beat before the next set. Why / Good sit in a closed Details dropdown (also on putting and chipping blocks in the block runner). End screen leads with "Holed X of Y" (plus "Inside 3 ft X of Y" for long stations). Putting mode cards show Last and Best (best by share). Custom session done screen adds "Holed X of Y" for putt blocks scored on makes.
- Balls hit (Profile all-time strip) opens Driving range / Putting / Chipping. Range sessions save putting and chipping block balls as `block_scores.shortBalls` from 2026-12-09 (no SQL); earlier ones count under Driving range. `total_balls` is unchanged.
- Profile row renamed Progress: Handicap trend, Test progress, Putting (latest Make, Lag, Putting Combine). Dial in stays under Club yardages.

## Scored blocks in custom sessions (2026-12-02)

- Builder (`/custom-session`): any block can turn on "Score this block" with a pass mark (default 70% of its balls, never over the ball count) and an optional target line (60 chars). Stored on the block as `score: { need, target? }` in the favorite's session JSON (`BlockScore` in `src/lib/drills.ts`, checked by `cleanScore` in `practicePlan.ts`).
- Runner: Hit and Miss buttons, "6 of 10" with Need 7 / Passed / Missed, Undo. Taps live on the active run (`taps` in localStorage `range-rat:active-session`), so a resumed session keeps them. Logic in `src/lib/blockScores.ts`. A scored block with no taps doesn't count.
- Done screen: "Passed X of Y scored blocks" with each block. Saved to `sessions.block_scores` (jsonb, `supabase-migration-block-scores.sql`; saves fall back without it). My Sessions and Saved cards show Last and Best for that session; the calendar day detail adds the pass line. Not on the Test tab.
- Shared links carry the score settings, so a receiver takes the same test. Access follows the builder (free keeps 1 custom session, Pro unlimited).

## Sim mode in custom sessions (2026-12-09)

- Builder (`/custom-session`, not Build a test) has a Range / Sim / launch monitor switch at the top (Range default, `ModeSwitch`). Sim stores `sim: true` on every full swing block (`SessionDrill.sim`, `PracticeBlock.sim`), so saved sessions, shared links and `/s/<code>` ("Sim mode") keep it. Scored full swing blocks show a Sim tag; the score fields say a target yardage is needed.
- Runner: scored full swing blocks with a target (fixed `yards` or a random block's number, as displayed) show `SimShotEntry` (`src/components/SimEntry.tsx`, same fields as the Stock Club Test monitor entry) instead of Hit and Miss. `classifySimShot` (`src/lib/simShots.ts`) uses `classifyMonitorShot` with the block's circle (default 5 yds). Each logged ball also adds "h" or "m" to taps, so ball boxes, pass marks, Undo and auto-advance work as before. No target: Hit and Miss stay. Logged balls live on the run as `shots`; a typed Checklist score clears them.
- Done screen adds `SimReport`: long, short, left, right, in grid, "Most misses went short (5 of 9).", one tip, carry vs target and offline spread. Range mode is unchanged.
- Saved per ball (target, carry, offline, result) as `sim` on each block in `sessions.block_scores`, with `mode: "sim"`. No SQL. `session_completed` adds `sim_mode: 1`. Free for everyone; miss patterns over time are for the January Stats tab (Pro). Custom tests do not have Sim mode yet.

## Session builder layout (2026-12-02)

- `/custom-session` works like a food ordering app: "+ Add block" opens a sheet (club grid from the bag only, longest first via `sortLongestFirst` in `src/lib/clubOrder.ts`; balls with - / + and 5, 10, 15 chips; Score this block; More for cue, tip, target note, drills, aid). "Add to session" closes the sheet and a golf ball arcs into the top counter (`flyBall` in `src/lib/flyBall.ts`, skipped with reduced motion). No templates, no preview step: Save or Start session from the footer.
- Block cards are one line (club, balls stepper, target icon if scored), open in place, have Add again (copy below, opened) and swipe left to remove with an Undo toast.
- Scored blocks: One shot (1 ball, Make or Miss) and a dispersion circle saved as `score.radius` (3, 5, 10 or 15 yds, default 5; `CIRCLE_SIZES` in `drills.ts`, checked by `cleanScore`). Shown in the runner and on `/s/<code>`. Older scored blocks have no radius and show no circle.
- Names are automatic ("Wedges · 30 balls") until renamed. Later: auto session timing.
- Runner batch (2026-12-02): scored blocks show a row of ball boxes (`BallSlots`, green check for Hit, soft red X for Miss, gold notch after the pass box, two rows over 12 balls, one big box for one shot). No early lock: Passed or Missed shows only once every ball is tapped (`tallyOf`). The last ball of a block (or a one shot) auto-advances after a short beat, except on the final block.
- Guided and Checklist (`src/lib/runMode.ts`, last choice in localStorage `range-rat:run-mode`): Guided is one block at a time; Checklist shows every block to check off in any order, scored blocks take a typed hit count (stored as taps via `tapsForScore`). A toggle at the top of the runner switches mid-session; checked blocks live on the run as `checked`. Builder footer and My Sessions / Saved cards start with two buttons (`StartButtons` in `src/components/SessionStart.tsx`); other starts use the last mode. Cards also have a Show blocks dropdown (`BlockPreview`).
- Block screen order (2026-12-03, for reading in the sun): target yardage big ("120 yds"), club under it, then "Hit = inside 5 yds" in bold on scored blocks, then the score and ball boxes, then the cue. No circle picture in the runner. Blocks with no target show the club big. The session done screen adds "Scored shots: 14 of 20 · 70%" (`scoredShotsLine`), done screen only.
- The golf ball waits for the phone keyboard to close (cue, tip or number field focused), then flies from the Add block bar.
- Target yardage (2026-12-02): every block with a club (not Any club, not putter) gets a target carry, filled from the club's saved yardage (`yardages.full_swing`, carry) when the club is picked, changed with - / + by 5 or typed (`TargetField`). No saved carry: empty with a nudge to Yardages. Stored as `yards` on the block (`SessionDrill.yards`, `PracticeBlock.yards`, checked by `cleanYards` in `practicePlan.ts`), shown on block cards, in the runner ("Target 150 yds", or "Target 150 yds · Hit = inside 5 yds" on scored blocks), on the dispersion circle, and on `/s/<code>`. Shared links carry it. No wedge partial yardages yet.

## Rename, name step and edit (2026-12-11)

- Home Your sessions card (`YourSessionsCard` in `src/routes/index.tsx`): two rows at most, Last session (Your usual, hidden while a session is in progress) on top, then the newest custom session (the next newest when Last session is that one; two custom sessions when Last session is hidden) with name, balls and Start (`/practice?run=<id>`), See all opens `?open=sessions`. Hidden when there is nothing to start. My Sessions cards: name on its own row next to a three dot menu (`SessionCardMenu` in `practice.tsx`: Edit, Share, Add to library for admins, Delete with the Remove / Keep confirm). Tap the name to rename. The Start sheet keeps its own Your usual row.
- Home tighten (2026-12-11): Practice and Play cards are compact (icon and title on one row, one line subtitle). This week and Streak sit side by side (`2fr 3fr`): "2 sessions · 70 balls", and the streak weeks with the week boxes (opens the calendar).

- My Sessions cards: tap the name to rename (name only, stats untouched, `renameFavoriteAsync`), pencil button opens `/custom-session?edit=<id>` with every block loaded (`fromDrill`; untouched blocks save back exactly as stored via `orig`).
- Every session save (new or edit) ends on the Name your session sheet (`NameStepSheet`), auto name pre-filled, Save off while blank. Tests skip it.
- An edit that changed blocks asks once: Save as new (default, a new favorite, original keeps its stats) or Replace (`replaceCustomSessionAsync`: same row gets a new id, so old runs stay saved under the old id and Last and Best start over). Free accounts at the limit only get Replace with a note. Shared links and library entries keep their own copy. No SQL.

## Random blocks (2026-12-05)

- Builder Add block sheet has a Standard / Random toggle. Random blocks: "Yardage only" (presets 50 to 100, 50 to 150, 100 to 150, 100 to 200, 150 to 250, or Custom min/max; club saved as Any club) or "Club and yardage" (2026-12-08, replaced Club control): same range picker, and every ball shows a club and a number ("7 Iron, 143"). Clubs are those whose carry is inside the range plus the next shorter and longer club when they have 5+ yds of room inside it (`mixClubs` in `randomTargets.ts`, stored on the block as `random.clubs`, mode `mix`, club "Mixed clubs"). Numbers stay inside the range, 85% to 105% of the club's carry (92% for driver), about 3 in 4 shorter than stock (`mixShotAt`). Carries are saved yardages, else `standardCarry` estimates, with a quiet "Using estimated yardages. Dial in yours" line in the builder when none are saved. Older `club` mode blocks still run. One block, N balls, one random target per ball (any whole yard). Can be scored with Hit/Miss and the dispersion circle; no One shot.
- Stored as `random: { min, max, mode }` on the block (`RandomSpec` in `drills.ts`, checked by `cleanRandom` in `src/lib/randomTargets.ts`). `drillsToBlocks` and shared links add a fresh `seed`, so every run gets new numbers and a resumed run keeps them (`targetAt`). Saved sessions and shares never store the seed.
- Runner: "Shot 3 of 10", big target, club or "Pick your club". Unscored random blocks step with Next shot (progress kept as "s" taps on the run); scored ones move on with each tap. Checklist mode lists every target.
- Random Practice (`/play`) has a Yardage range picker (Every club, the same presets, Custom), localStorage `range-rat:random-range`; with a range each shot is a random yardage and the bag club with the closest carry.

## Dial in yardages (2026-12-05, free)

- `/dial-in` (`src/routes/dial-in.tsx`, logic `src/lib/dialIn.ts`): clubs shortest to longest with a progress bar. Per club: a text box per carry, minimum 6 shots (up to 15), stock = average after dropping clear mishits (`computeStock`: off the median by more than 3 MADs, 8% or 8 yds, at most a third dropped, shown faded as Dropped). Saving writes the number to `yardages` (same as Quick setup) right away, so the golfer can stop any time; typed shots are kept per club and swing (localStorage `range-rat:dial-in-draft:<uid>`).
- Any club and any swing (Full, ¾, ½) can be dialed in directly from the club list, in any order (2026-12-06). Redo any club any time.
- Every dial in is kept in `yardage_dial_ins` (`supabase-migration-dial-in.sql`, with grants; in `api/delete-account.ts`) plus a per-account local copy that uploads later if the table is missing. Free sees the latest number; the "over time" list per club is Pro.
- Entry points: slim Dial in button (`DialInButton` in `src/components/YardageTools.tsx`, shows "3 of 12") at the top of Profile's Club yardages (the table below is labeled Quick setup) and at the top of the `/yardages` buttons (Home's Yardages tile). Yardages use the Ruler icon everywhere. Events: `dial_in_started`, `dial_in_club_saved`.

## Yardage display setting (2026-12-05)

- "Yardage display" switch (`RoundingToggle` in `src/components/YardageTools.tsx`) lives only on `/yardages` and Profile's Club yardages, not in settings (2026-12-06): Exact (default) or Nearest 5 (`src/lib/yardRounding.ts`, localStorage `range-rat:yard-rounding`, device only). Display only: saved numbers stay exact. Used by `/yardages` and the print card, block targets and random targets in the runner, builder cards and carry fill, Show blocks, `/s/<code>`, Dial in, and Random Practice range shots. The Quick setup editor always shows exact numbers. Tests keep their own 5 yard steppers.

## Build a test (2026-12-02)

- Test tab "Your tests" section: "Build a test" opens `/custom-session?mode=test` (every block scored, no switch). Saves to `custom_tests` (`supabase-migration-custom-tests.sql`, with grants; in `api/delete-account.ts`), never My Sessions. Logic and local copies in `src/lib/customTests.ts`.
- Free builds `FREE_TEST_LIMIT` (1) test; tests received from a link (`shared-<code>` ids) don't count. Pro unlimited. Taking tests, results, last and best are free; the trend and history under Your progress are Pro (`CustomTestProgress` in `tests.tsx`).
- Runs in `BlockSessionView` with Hit and Miss on every block (active run in localStorage `range-rat:active-custom-test`). Pass = every block passed; unplayed blocks count as 0 hits. Results save to `test_attempts` as `test_id = custom:<id>` (club = test name, shots = per block results); `fetchTestAttempts` skips those rows. They count for the streak and calendar.
- Share: card share sends `/s/<code>?test=1`; results "Challenge a friend" adds `&s=hits-total` (unverified, like the Combine). `/s/<code>` shows "Jacob scored 24 of 30. Can you beat it?" and Take the test goes to `/tests?shared=<code>&s=...` (through signup for logged-out visitors). The receiver's results show "You beat Jacob by 3" with Send it back. Events: `test_started` / `test_completed` / `test_shared` with `test: "custom"`, `custom_test_built`, `shared_test_started`.

## Session library v1 (2026-12-02, admin only)

- Admin accounts live in `public.admins` (Jacob's account only; no insert policy, app users only get select). `is_admin()` (security definer) is what RLS and the app check. Migration: `supabase-migration-library.sql` (with grants).
- `public.library_sessions`: name, optional description (280 chars), `blocks` (SessionDrill rows, same shape as favorites), `skills` (wedges, irons, driver, putting, short-game, indoor), `level` (beginner, intermediate, advanced), `total_balls`, `source_id` (the My Sessions favorite id). `saved_by` and `status` (pending, approved, rejected) are there for creators and user submissions later. Every policy is admin only for now.
- App: `src/lib/library.ts` (`useIsAdmin`, fetch, add, update, remove), `src/components/library/` (LibraryForm, LibraryLink, LibrarySaveButton). Admins see a library icon on My Sessions cards and an "Open library" row at the top of My Sessions. `/library` is the hidden page (edit tags, remove, show blocks); others see "This page isn't available". Home is untouched on purpose: the page is self-contained so it can move into a future Home or Practice section.
- Next (spring): free users see a few library sessions, Pro unlocks all. That needs a new select policy for approved rows and a way to run an entry.

## Weekly streak and golf calendar (2026-12-02)

- Weekly streak (Monday to Sunday, Eastern): a week counts with any session, test, Combine or round played (course or sim). No grace weeks. Logic in `src/lib/activity.ts`; calendar in `src/components/GolfCalendar.tsx`; Home's Streak tile opens `StreakSheet`, Profile has a Golf calendar card.
- Calendar colors: green practice, navy played, gold both, white dot = sim round. Free: current month. Pro: past months, year view, tap a day, insights.
- Share my month: button under the calendar (sheet and Profile) draws a 1080x1920 story image (`drawMonthCard` in `src/lib/monthShare.ts`): logo, month calendar on a white panel, streak (current month) or active weeks, practice days, rounds, rangeratapp.com. Share sheet, else download. Free; Pro can share any month they can view. Logs `calendar_shared`.
- Log a round has a Date played field (defaults to today in phone time; `localToday` in `profile.tsx`, never `toISOString`, which is UTC and reads tomorrow on US evenings). Backlogged rounds show on the calendar but count for the streak only when logged in the same Monday Eastern week they were played: `handicap_history.logged_at` (`supabase-migration-round-logged-at.sql`, null on older rows = on time) and `noStreak` on the event in `activity.ts`.
- Handicap trend on Profile has range tabs 1M, 3M (default), 6M, YTD, 1Y, All (`HandicapTrend` in `profile.tsx`); the line starts at the index held on the range's first day and the top line reads "Down 1.4 since Sep 6".
- Rounds vs index (`supabase-migration-rounds.sql`): `handicap_history.kind` is `round` (course or sim, 9 or 18, optional stats, no handicap) or `index` (Update index button, onboarding). Range Rat is not a handicap tracker. Sim rounds never store putts and stay out of round stat tiles, stat detail and Built for you; only course rounds feed those. The handicap trend reads index rows only.

## Fonts and press feel (2026-12-12)

- Two fonts, matching the TikTok brand: Barlow Condensed (headings in bold caps through `--font-display`, h1 to h3 and `.font-display`; numbers through `.font-stats`) and Inter Tight for everything else. Typed text in `.font-display` inputs keeps its case. Share images (Combine card, Share my month) use the same two. Instrument Serif and plain Inter are no longer loaded.
- Type scale (2026-12-12, `styles.css` utilities): `type-hero` 56, `type-title` 40 (every page title, no period at the end), `type-card` 24 (card, sheet and dialog titles) in Barlow bold caps; `type-label` 12 caps (section labels), `type-tag` 10 caps (badges), `type-button` 15 caps (all buttons, also the shadcn `Button` default), `type-chip` 13 caps (small buttons and pills), `type-sentence` 17 (a cue or tip shown as a title, normal case). Body text is Inter Tight at 15, small text 13, tiny 11 (tab bar 11 caps). Numbers use `font-stats`. These classes sit after Tailwind's, so they win over any `text-[..]` on the same element. Use them instead of one-off sizes, weights or letter spacing. No italics.
- Every button and link shrinks to 97% while pressed (base rule in `styles.css`, off with reduced motion). Don't add per-button `active:scale-*`; color tints like `active:bg-muted` are fine.

## Loading screen (2026-12-02)

- `LogoSwing` (`src/components/LogoSwing.tsx`, CSS in `styles.css`): the RR fades in, the tail is uncovered along its arc like a swing, the tick marks pop in and a golf ball pops off the tail tip and flies away, about 0.9s. Layers in `public/brand/swing/` are cut from `icon-rr.png` (white on clear, used as SVG masks so one set works in light and dark). The loading screen stays at least 950ms (was 800). Reduced motion shows the finished logo. The first open of each day (localStorage `range-rat:swing-day`) plays it slower, about 1.3s, with a 1.4s minimum screen.

## Data notes

- Up and downs are stored as a count (0-18), not a percent. GIR and fairways are stored as rounded percents (`parsePercentEntry` in `src/routes/profile.tsx`).
- Handicap lives in two places: `profiles.handicap` (current index) and `handicap_history` (each logged round). The Practice tab caches it in localStorage `rangeRat_handicap`.
- Combine history saves to the `combine_attempts` table (created 2026-11-18 with grants) with a per-account localStorage copy (`src/lib/combine.ts`); older browser-only results upload on the next Combine visit.

## Onboarding and first session (2026-11-15)

- Flow: Welcome, Sign up (in-app email code), Name, Bag (skippable), then on phones only `/onboarding/install` (Add to Home Screen steps, iPhone or Android), then Home. The install step sets `rangeRat_onboarding_complete` when the user leaves it; desktop or already-installed users skip it (`isMobileDevice`, `isHomeScreenDone` in `src/lib/pwa.ts`).
- Quick start: `/practice?start=quick` starts a Standard Quick session once bag and level load (`src/lib/quickStart.ts`), resumes any session in progress instead, uses default clubs for an empty bag, never reads or writes builder prefs, and clears the param. Home's "Start your first session" card (zero finished sessions, no Resume card) links to it.
- Funnel on 2026-11-15 (last 90 days): 15 signed up, 12 finished onboarding, 3 finished a session, 0 finished a second. Every user without a session left on signup day and never returned.
- Not built yet: a follow-up email 1-2 days after signup to users with no finished session, linking to quick start (Resend, Vercel cron, a sent-once flag). Don't claim "20 minutes": Standard Quick is about 30.
- `routeTree.gen.ts` is maintained by hand (no router plugin); add new routes by copying an existing entry's pattern.

## App emails (2026-12-02)

- Sent through Resend from "Jacob at Range Rat" <hello@send.rangeratapp.com> (domain verified, DMARC set at Porkbun), reply-to support@rangeratapp.com. Shared layout and sending in `api/_email.ts`, copy in `api/_emailTemplates.ts`. Personal note from Jacob on top, stats in company voice, one button.
- Welcome: sent by `api/notify-signup.ts` (profiles INSERT webhook), once per account (`welcome_sent_at`). New signups only, no backfill. Button: `/practice?start=quick`.
- Daily job `api/email-cron.ts` (Vercel Cron `0 23 * * *` in `vercel.json`, Hobby plan, needs `CRON_SECRET`). Sundays Eastern: weekly recap to golfers with a session, test, Combine or logged round in the last 7 days (button `/practice`). Every day: one nudge 14 to 60 days after the last practice (or signup if they never practiced), not again until they practice again (`last_nudge_at`). `?dry=1` with the cron header lists who would get what without sending.
- Free users get a founding member P.S. while the Stripe offer is open, until `FOUNDING_PITCH_ENDS` (Jan 1, 2027 ET) in `api/_email.ts`. Pro users never see it.
- Opt out: `profiles.emails_enabled` (`supabase-migration-emails.sql`), set by the Practice emails row on Profile or the signed unsubscribe link `api/email-unsubscribe.ts` (`EMAIL_UNSUBSCRIBE_SECRET`, also sends List-Unsubscribe one-click headers). Account emails (codes, resets) ignore it.
- Signed-out taps on an email button go through sign in, then land on the button's path (`rememberEmailLanding` in `src/lib/combineShare.ts`). No auto-login links, on purpose: a forwarded email could open the account.

## Usage tracking (2026-11-18)

- Table `public.app_events` (`supabase-migration-app-events.sql`, run with its grant): insert own rows only, no select policy, so query it in the SQL Editor. `user_id` is set null when an account is deleted.
- Helpers in `src/lib/trackEvent.ts`: `track` (fire and forget), `trackSettled` (one event after autosave edits settle), `trackBeforeLeaving` (waits up to 0.8s before a full page navigation), `useTrackOnce` (once on mount). Logged-out users are skipped. Properties never hold names, emails or typed text.
- Events: `tab_viewed` (`__root.tsx`), `game_started` / `game_completed` (every game and the Combine), `session_started` / `session_completed` / `first_session_completed` (`practice.tsx`), `test_started` / `test_completed` / `test_shared` (`tests.tsx`), `bag_saved`, `yardages_saved`, `paywall_viewed` (`ProModal`; ProGate pages send a feature name, other locked cards send the path), `upgrade_clicked`.
- The privacy policy (`src/routes/privacy.tsx`, effective 2026-11-18) describes this tracking, Sentry, and account deletion. Update it when data handling changes.

## Planned: miss direction tracking (not built yet)

Goal: like GHIN, let golfers record which way they missed, then use it to pick what to practice.

- **Log Round form (Pro):** add counts for fairway misses (left, right) and green misses (left, right, short, long), next to the existing GIR and Fairways fields in `src/routes/profile.tsx`.
- **Storage:** new nullable columns on `handicap_history` via a new `supabase-migration-*.sql` file, with the same fallback pattern `saveHandicapSnapshot` in `src/lib/db.ts` already uses. Keep existing rounds valid when these are empty.
- **Display:** show the miss split in the stat detail sheet on Profile.
- **Recommendation:** extend `recommendGoal` in `src/lib/drills.ts` so a lopsided miss pattern can win, with a reason like "7 of 9 fairway misses went right". Map to existing categories: left/right misses to Accuracy or Shot Shaping (driver misses to Driver), short/long green misses to Distance Control.
- **Working on it:** when a miss pattern drives the recommendation, the generated session should include drills aimed at that miss (e.g. a right miss gets alignment, path and draw-feel drills).
- **Decide before building:** exact fields, whether to also accept a single "usual miss" instead of counts, whether free users can log misses, and how many rounds to look at (latest round vs last few).

## Open items

- Locked cards on Home, Games, Practice and Profile pass no `feature` to `ProModal`, so `paywall_viewed` records the path there.
- `StatsSection` in `src/routes/profile.tsx` (Last 7 days chart and Recent sessions) is defined but never rendered.
- The "Welcome to Pro" modal on Practice (`?upgraded=true`) is unreachable; checkout returns to `/pro-welcome`.
- Leftover branches `fix/up-and-downs-rate` and `claude/bold-babbage-t4vd7u` can be deleted on GitHub, along with merged `claude/*` branches from PRs 23 to 28.
