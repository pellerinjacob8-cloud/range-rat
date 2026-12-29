# Yardages

Read before changing club yardages, Dial in, the print card or how yardages are shown.

## Quick view and print card

- Yardages (2026-11-18): the quick view is free. Print card (3 x 5 in yardage book layout, `window.print`) is free for everyone since 2026-12-02, with a "Made with Range Rat" line and the monogram at the bottom. Planned Pro yardage tools: club notes and the yardage walkthrough, with free users still able to enter yardages by hand.

## Dial in yardages (2026-12-05, free)

- `/dial-in` (`src/routes/dial-in.tsx`, logic `src/lib/dialIn.ts`): clubs shortest to longest with a progress bar. Per club: a text box per carry, minimum 6 shots (up to 15), stock = average after dropping clear mishits (`computeStock`: off the median by more than 3 MADs, 8% or 8 yds, at most a third dropped, shown faded as Dropped). Saving writes the number to `yardages` (same as Quick setup) right away, so the golfer can stop any time; typed shots are kept per club and swing (localStorage `range-rat:dial-in-draft:<uid>`).
- Any club and any swing (Full, ¾, ½) can be dialed in directly from the club list, in any order (2026-12-06). Redo any club any time.
- Every dial in is kept in `yardage_dial_ins` (`supabase-migration-dial-in.sql`, with grants; in `api/delete-account.ts`) plus a per-account local copy that uploads later if the table is missing. Free sees the latest number; the "over time" list per club is Pro.
- Entry points: slim Dial in button (`DialInButton` in `src/components/YardageTools.tsx`, shows "3 of 12") at the top of Profile's Club yardages (the table below is labeled Quick setup) and at the top of the `/yardages` buttons (Home's Yardages tile). Yardages use the Ruler icon everywhere. Events: `dial_in_started`, `dial_in_club_saved`.

## Yardage display setting (2026-12-05)

- "Yardage display" switch (`RoundingToggle` in `src/components/YardageTools.tsx`) lives only on `/yardages` and Profile's Club yardages, not in settings (2026-12-06): Exact (default) or Nearest 5 (`src/lib/yardRounding.ts`, localStorage `range-rat:yard-rounding`, device only). Display only: saved numbers stay exact. Used by `/yardages` and the print card, block targets and random targets in the runner, builder cards and carry fill, Show blocks, `/s/<code>`, Dial in, and Random Practice range shots. The Quick setup editor always shows exact numbers. Tests keep their own 5 yard steppers.
