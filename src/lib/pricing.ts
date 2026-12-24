// The Pro prices shown in the app. Change them here only. Checkout charges the
// Stripe prices behind PRICES in stripe.ts, and the founding line in
// api/_email.ts names the monthly price too, so update those together.
const MONTHLY = 4.99;
const YEARLY = 49.99;

export const MONTHLY_PRICE = `$${MONTHLY.toFixed(2)}`;
export const YEARLY_PRICE = `$${YEARLY.toFixed(2)}`;
// Yearly against twelve months of monthly
export const YEARLY_SAVING = `${Math.round((1 - YEARLY / (MONTHLY * 12)) * 100)}%`;
