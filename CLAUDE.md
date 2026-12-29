# Range Rat

Golf practice web app (rangeratapp.com). Solo founder and developer. Vite + React + TanStack Router, Supabase for auth and data, Stripe for Pro, deployed on Vercel from `main`.

## How to work in this repo

- Never push to `main`. Open a PR, wait for the Vercel preview check to pass, then wait for the owner to say merge. Stack small changes into one PR.
- Confirm the spec with the owner before building a feature.
- Before asking to merge, run `npm run build`. It runs `scripts/check.mjs` (em dashes, new table grants, row security, account deletion), type checks the app and `api/`, then builds. There is no test suite; check logic with a quick script when needed.
- Vercel preview links need a Vercel login (Deployment Protection), so the owner usually can't open them on a phone. The local dev server may also fail to start inside Claude sessions; say so instead of claiming a browser check.
- New Supabase tables made in the SQL Editor get no API grants on this project. Every new migration must `grant` what the app needs to `authenticated`, and to `service_role` if `api/delete-account.ts` (or another server route) touches the table. Without it, writes fail quietly and account deletion can break.
- No em dashes anywhere: code comments, commit messages, PR text, or replies.
- Only change what was asked. Don't refactor or reformat unrelated code.
- If the code disagrees with what the owner describes, stop and say so instead of guessing.
- Keep this file short. Feature notes go in the matching `docs/` file, updated in the same PR as the change. When a new note replaces an old one, delete the old one.

## Read before you change

Read the matching file before touching that part of the app. A change can need more than one.

| Working on | Read |
|---|---|
| Upgrade page or pop-up, saving limits, weekly free taste, Stripe | `docs/pro-and-payments.md` |
| Home, Practice tab layout, Start button, bottom menu, Stats, Profile, rounds, streak, calendar, tour, loading screen | `docs/home-and-stats.md` |
| Range quiz, plans, block runner, Putting Green, preview sheet | `docs/range-practice.md` |
| Session builder, My sessions, scoring, Sim mode, misses, random blocks, shared sessions, library | `docs/session-builder.md` |
| Test tab, tests, Combine, score sharing | `docs/tests.md` |
| Putting and chipping blocks, putting tests, Chipping, Up and Down, games | `docs/short-game-and-games.md` |
| Yardages, Dial in, print card, rounding | `docs/yardages.md` |
| Signup, onboarding, email verification, bot check, new routes, emails | `docs/signup-and-emails.md` |
| Any screen, card, button, font or size | `docs/design.md` |
| Miss direction tracking, known leftovers | `docs/planned.md` |

## Free vs Pro (verified 2026-10-29)

Pro is checked with `isPro` from `src/context/AuthContext.tsx` (reads `profiles.is_pro`, set by `api/stripe-webhook.ts`). Pages are gated with `<ProGate>` (`src/components/ProGate.tsx`); locked cards open `<ProModal>`.

- **Pro:** Random Practice (`/play`, `/play/solo`, `/play/game`), the Combine trend, Grid Game, Fairway Game, unlimited saved custom sessions (free keeps 1), round stat charts and "vs last", Built for you sessions on Practice (the last logged round shapes the range session; putting-heavy rounds point to the Putting Green), practice balance (adds a skipped add-on), and the Pro plans (Scoring day, Ball striking, Pre-round, Play holes). Free accounts get a weekly taste of the last two, see Free taste below.
- **Free:** Logging round stats (GIR, fairways, putts, up and downs) and reading every round's numbers in Round History (never blur a golfer's own numbers, 2026-12-27). The Combine, with unlimited retakes (2026-12-27). Today's day detail on the calendar. Range practice on the Standard plan (Quick or Full, Control and Tee shots add-ons, Learning or Experienced cues, Tip pills, wedge targets from saved yardages), all putting modes, the Putting and Chipping quizzes, Chipping (Shot Mix, Distance Ladder, Up and Down), Round Warm Up, Closest to Pin, bag editor, club yardages, the `/yardages` on-course quick view (Home card), handicap updates, handicap trend chart, round history, all-time stats.
- **Limits:** Free accounts keep 1 saved session (checked only when they save) and build 1 test. Pro is unlimited. Practice is never capped: run anything, share anything, keep one.
- **Free taste, each week from Monday Eastern:** one Built for you session, and one rotating Pro plan all week.
- `profiles.is_pro` can only be changed by the server: trigger `protect_is_pro` (`supabase-migration-protect-is-pro.sql`, run 2026-12-02) keeps it unchanged for app users. Pro gates in the app are otherwise UI only.

## Data notes

- Up and downs are stored as a count (0-18), not a percent. GIR and fairways are stored as rounded percents (`parsePercentEntry` in `src/routes/profile.tsx`).
- Handicap lives in two places: `profiles.handicap` (current index) and `handicap_history` (each logged round). The Practice tab caches it in localStorage `rangeRat_handicap`.
- Combine history saves to the `combine_attempts` table (created 2026-11-18 with grants) with a per-account localStorage copy (`src/lib/combine.ts`); older browser-only results upload on the next Combine visit.

## Usage tracking (2026-11-18)

- Table `public.app_events` (`supabase-migration-app-events.sql`, run with its grant): insert own rows only, no select policy, so query it in the SQL Editor. `user_id` is set null when an account is deleted.
- Helpers in `src/lib/trackEvent.ts`: `track` (fire and forget), `trackSettled` (one event after autosave edits settle), `trackBeforeLeaving` (waits up to 0.8s before a full page navigation), `useTrackOnce` (once on mount). Logged-out users are skipped. Properties never hold names, emails or typed text.
- Events: `tab_viewed` (`__root.tsx`), `game_started` / `game_completed` (every game and the Combine), `session_started` / `session_completed` / `first_session_completed` (`practice.tsx`), `test_started` / `test_completed` / `test_shared` (`tests.tsx`), `bag_saved`, `yardages_saved`, `paywall_viewed` (`ProModal`; ProGate pages send a feature name, other locked cards send the path), `upgrade_clicked`.
- The privacy policy (`src/routes/privacy.tsx`, effective 2026-11-18) describes this tracking, Sentry, and account deletion. Update it when data handling changes.
