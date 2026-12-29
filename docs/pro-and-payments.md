# Pro and payments

Read before changing the upgrade page or pop-up, saving limits, the weekly free taste, or Stripe. The Free vs Pro list itself is in CLAUDE.md.

## Upgrade page and pop-up

- Upgrade page (`/upgrade`, 2026-12-23): headline and points live in `src/components/ProPoints.tsx`, shared with the `ProModal` pop-up, and must match what is really gated. The pop-up (2026-12-23) is a bottom sheet on phones and a centered card from 640px: reason line, headline, short sample chart, first three points, price line, then Go Pro straight to Stripe checkout on the monthly plan, and See yearly and more opens `/upgrade`. Its price and button are pinned, so they always show. `upgrade_clicked` carries `from: "popup"` or `"page"`. Prices shown in the app come from `src/lib/pricing.ts`; the founding line in `api/_email.ts` and the Stripe prices are separate. The founding deadline under the button comes from the Stripe coupon's expiry, else December 31, 2026, and hides once past. `/pro-welcome` (where checkout returns) waits up to 30 seconds for the webhook, then shows three first steps.

## Saving limit and weekly free taste

- Favorites, the saved sessions (one list since 2026-12-29): free accounts keep 1 in total, however it was made (`FREE_LIMIT` and `isAtFreeLimit` in `src/lib/favorites.ts`), checked only when they save; Pro is unlimited. Run anything, share anything, keep one. Practice is never capped (2026-12-27): at the limit, Guided or Checklist in the builder runs the session without saving (`src/lib/unsavedRun.ts`, `/practice?once=1`, run source `unsaved`), and Save shows one small Pro line, no pop-up, in the builder, on the done screen and under the star in All. Accounts that already have more (for example after leaving Pro, or one of each kind from before) keep and run them.
- Weekly free taste (2026-12-02, `src/lib/freeTaste.ts`): weeks start Monday midnight Eastern (`weekKey`). Free accounts get one Built for you session a week (Built for you and practice balance both count); a finished range session with any Built for you block saves `bucket: "for-you"` on `sessions`, and `usedForYouThisWeek` reads that, so it holds across devices. Free accounts can also run one Pro plan all week, rotating Scoring day, Ball striking, Pre-round, Play holes from the week of 2026-11-30 (`freePlanThisWeek`), with a "Free this week" badge. No extra pop-ups: after the free session the Built for you card and done screen say it's back Monday.

## Stripe and promo codes

- Promo codes: entered on Stripe's hosted checkout (`allow_promotion_codes: true` in `api/create-checkout-session.ts`). No in-app code field.
- `profiles.is_pro` can only be changed by the server: trigger `protect_is_pro` (`supabase-migration-protect-is-pro.sql`, run 2026-12-02) keeps it unchanged for app users. Pro gates in the app are otherwise UI only.
- Only `profiles.is_pro` is stored from Stripe; the customer is found by email. Deleting an account (`api/delete-account.ts`) cancels every live Stripe subscription for that email first, and keeps the account if Stripe fails.
- Stripe webhook (2026-12-28): any failure answers 500 so Stripe retries, and the subscription status is read fresh from Stripe each time. `past_due` leaves Pro on while Stripe retries the card; Pro ends on canceled, unpaid, paused, or a failed renewal with no retry left.
