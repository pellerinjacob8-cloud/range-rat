# Short game and games

Read before changing putting or chipping blocks, putting tests, Chipping, Up and Down or any game.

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

## Games how-to cards (2026-12-29)

- Six games have three swipeable how-to slides: Closest to Pin, Up and Down, Grid Game, Fairway Game, Random Practice Solo and Game Mode. They open by themselves the first time on a phone (localStorage `range-rat:howto-seen`, no SQL), then from the white "How to play" pill on the opening picture (`GameIntro`). Screens with no picture (during a game, Random Practice Solo, Fairway setups) keep a small "?" in the top bar (`headerAction` on `AppShell`). Words live in `src/lib/howTo.ts`, pictures in `src/components/GameArt.tsx` (`HowToArt`, `GameIntroArt`), sheet and button in `src/components/HowTo.tsx`. New game: add it to all three.
- Each opening screen has `GameIntro`: name, one plain line, a small picture. Keep the words simple enough for a 5 year old.
- Picture style (Jacob): scored block turf, small red flag, white circle; ball flights are TV tracers from behind the golfer, green for good and red for a miss. One animation per slide, plays once and holds, off with reduced motion (`rr-art` in `styles.css`).
- Closest to Pin: Balls each (1 to 10, default 1) and a Tie button. A tie gives no point to either player; the pin number still moves on. More than 2 players is a later idea.
- Fairway Game opens on two cards, Solo and Two Players, each with its own setup. Two Players: most hits wins.
- Back on every game goes to the Games tab, not the page it was opened from (`backTo` on `AppShell`, 2026-12-29). Solo and Game Mode go back to Random Practice, then Games. Leaving Up and Down goes to Games too, however it was opened.
- Up and Down's old How it works box is gone; the slides replace it.
