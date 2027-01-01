# Tests

Read before changing the Test tab, any test, the Combine or score sharing.

## Consistency tests (2026-11-28)

- `/tests` is the Test tab in the bottom bar. It holds the Combine card (Benchmark), the consistency tests, and Your progress (Combine trend plus test trends, Pro). Each test card has Run again with the last setup. Tests: Stock Club Test (30 balls, one club, pass 21), Distance Ladder (5 wedge rungs x 4 balls, pass 12), Fairway Finder (20 tee shots, pass 12). Engine and storage in `src/lib/tests.ts`, screen in `src/routes/tests.tsx`.
- Lengths: Stock 10/20/30, Ladder 10/20 (2 or 4 per rung), Fairway 10/20; default is the longest. Pass mark stays the same percentage (`passMark(def, balls)`). Length is saved as `total`; best and "vs last time" compare the same length only, trends use % in with hollow dots for short tests.
- Range mode: one tap per ball (In, Left, Right, Short, Long). Monitor mode: carry and offline per ball, classified by `classifyMonitorShot`, plus carry spread, bias and offline spread.
- Lobby (2026-12-06): four collapsed rows, one line each until tapped (`LobbyRow`, open rows kept in localStorage `range-rat:test-rows`): Your tests, Stock tests (two closed groups inside: Driving range and Putting, `SubRow`, same open list), Combines (Range Rat Combine and Putting Combine), Your progress.
- Stock Club Test target carry (2026-12-09): starts at the saved full swing carry, - / + move 1 yd, tap the number to type any yardage (`Stepper` with `typeable`).
- Stock Club Test setup shows the dispersion target (`DispersionTarget` in `DispersionCircle.tsx`) under the Window stepper, sized to the window.
- Fairway Finder setup shows the fairway picture (`FairwayTarget` in `DispersionCircle.tsx`, 2026-12-15) under the Fairway width stepper, sized to the width. Display only.
- Share my score on Stock, Ladder and Fairway sends a `/take?...` link (`src/lib/testShare.ts`): the setup and score travel in the link (unverified). `/take` is public and shows the score card with the same setup; Take the test (or Sign up free to play) stores the setup in localStorage `range-rat:test-take` and starts it on `/tests?take=1` (through signup via `rememberTestTakeVisit`, referral source `test_take`). Range or monitor follows the taker's device. No result comparison. Logs `shared_test_started` with the test id.
- Free: take any test, results screen, last and best on each card, share. Pro: progress section (trend, carry spread trend, all-time miss pattern, history). Raised by paying user Hari (dispersion and distance consistency).
- Results save to `test_attempts` (`supabase-migration-test-attempts.sql`, with grants) plus a per-account localStorage copy; an unfinished test resumes from localStorage `range-rat:active-test`. Events: `test_started`, `test_completed`, `test_shared`. The old Putting Test Coming soon card is gone (replaced by Putting tests, 2026-12-06).
- Next: progressive targets, shareable weekly challenge, scored blocks in custom sessions, results feeding Built for you.

## Build a test (2026-12-02)

- Test tab "Your tests" section: "Build a test" (`BuildRow`, always above your tests) opens `/custom-session?mode=test` (every block scored, no switch). Saves to `custom_tests` (`supabase-migration-custom-tests.sql`, with grants; in `api/delete-account.ts`), never My Sessions. Logic and local copies in `src/lib/customTests.ts`.
- Free builds `FREE_TEST_LIMIT` (1) test; tests received from a link (`shared-<code>` ids) don't count. Pro unlimited. Taking tests, results, last and best are free; the trend and history under Your progress are Pro (`CustomTestProgress` in `tests.tsx`).
- Runs in `BlockSessionView` with Hit and Miss on every block (active run in localStorage `range-rat:active-custom-test`). Pass = every block passed; unplayed blocks count as 0 hits. Results save to `test_attempts` as `test_id = custom:<id>` (club = test name, shots = per block results); `fetchTestAttempts` skips those rows. They count for the streak and calendar.
- Share: card share sends `/s/<code>?test=1`; results "Challenge a friend" adds `&s=hits-total` (unverified, like the Combine). `/s/<code>` shows "Jacob scored 24 of 30. Can you beat it?" and Take the test goes to `/tests?shared=<code>&s=...` (through signup for logged-out visitors). The receiver's results show "You beat Jacob by 3" with Send it back. Events: `test_started` / `test_completed` / `test_shared` with `test: "custom"`, `custom_test_built`, `shared_test_started`.

## Combine share link and head-to-head

- Combine share link (2026-11-18): "Share my score" on results shares a score card image (drawn on the phone) and a `/challenge?...` link. The score travels in the link, so it is never labeled verified. `/challenge` is public; "Take the Combine" sends logged-out visitors to signup, logs `signup_referred` when the account is created, and lands them on `/combine`. Shares log `combine_shared`. Head-to-head: "Take the Combine" keeps the challenger's score on the device (localStorage `rangeRat_challenge`, 30 days); the next finished Combine shows "You beat Jacob by 6" with Send it back, logs `challenge_completed`, and clears it.
