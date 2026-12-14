# LittleHours subscription (v1.2) design

Status: approach agreed with Jacob on 2026-12-14. Built on top of the v1.1 onboarding branch.

## Decisions

| Topic | Decision |
|---|---|
| Price | £4.99 a month (Apple's price point nearest £5), auto-renewing |
| Billing | Apple In-App Purchase only, run through RevenueCat (`@revenuecat/purchases-capacitor`) |
| Where people pay | Only in the iPhone app. No Stripe, card form or payment link on the website or in the app |
| Who is checked | Every account, on the server, on the website and in the app alike |
| Trial | 30 days free from account creation, given by our server (no card, works on the web too). No Apple introductory offer, so nobody gets two trials |
| Existing accounts | Free forever. Every account that exists when the switch is turned on is added to `complimentary_accounts` |
| After the trial or a lapse | Read-only: can view and export data, cannot add or change children, attendance or invoices, send invoice emails or use the assistant |
| Signed-out website visitors | See a landing page with an App Store link instead of the sign-in form |
| Rollout | Behind `SUBSCRIPTIONS_ENABLED`, because the iPhone app loads the live site. Off = today's behaviour |

## Access rule

`getAccess(userId)` in `lib/subscription.js` returns `{ status, canWrite, trialEndsAt, expiresAt }`:

1. Switch off: `status: 'free'`, `canWrite: true`.
2. Row in `complimentary_accounts`: `status: 'complimentary'`.
3. Row in `subscriptions` with `expires_at > now()`: `status: 'subscribed'` (includes cancelled-but-not-yet-expired and Apple's billing grace period).
4. `user.createdAt + TRIAL_DAYS (30) > now()`: `status: 'trial'`.
5. Otherwise `status: 'expired'`, `canWrite: false`.

## Data

- `subscriptions (user_id PK → user.id ON DELETE CASCADE, product_id, store, expires_at, will_renew, last_event, updated_at)`.
- `complimentary_accounts (user_id PK → user.id ON DELETE CASCADE, reason, created_at)`. Written only by `scripts/comp-existing-accounts.mjs` or by hand, never by an endpoint (same pattern as `trusted_accounts`).
- Both created ensure-on-first-use and in `migrateDatabase()`.

## Server

- `POST /api/billing/revenuecat`: RevenueCat webhook. Checks `Authorization` against `REVENUECAT_WEBHOOK_SECRET`. For any event it re-reads the subscriber from the RevenueCat REST API (`REVENUECAT_SECRET_KEY`) and upserts `subscriptions`, so event order and duplicates don't matter. RevenueCat `app_user_id` = Better Auth user id.
- `POST /api/billing/refresh`: signed-in user; same re-read for themselves. The app calls it straight after a purchase or restore so access unlocks without waiting for the webhook.
- `GET /api/billing/status`: returns `getAccess()` for the Settings screen and banner.
- Write guard: `requireWriteAccess(userId)` throws a `PaymentRequiredError` (HTTP 402, message "Your free trial has ended. Subscribe in the LittleHours iPhone app to keep adding records.") in every POST/PUT/PATCH/DELETE route for children, attendance, invoices, send-invoice, chat, sync and settings data. Account deletion, push device registration and auth stay open. GET routes stay open.
- Cron reminders skip expired accounts.

## App and website

- Settings > Subscription: status line (trial days left, renews on, complimentary), and in the iPhone app: Subscribe (£4.99/month), Restore purchases, Manage subscription (App Store page), plus Terms of Use (Apple standard EULA) and Privacy links, as guideline 3.1.2 requires.
- On the website the same section says "Subscribe in the LittleHours iPhone app" with an App Store link. No price, no button, no payment link.
- Banner on every page when trial has 5 days or fewer left, or has ended.
- A 402 from any API shows the paywall sheet (app) or the App Store message (web).
- The native plugin is configured with the signed-in user id (`Purchases.logIn`) and logged out on sign-out.
- Delete account: adds "Deleting your account doesn't cancel your Apple subscription. Cancel it in Settings > Apple ID > Subscriptions." with a Manage subscription button.
- Landing page: signed-out visitors outside the iPhone app see `/` as a landing page with an App Store badge. Inside the app, signed-out visitors keep the v1.1 onboarding flow. Coordinate with the onboarding proxy logic rather than replace it.

## Errors and edge cases

- RevenueCat down: `refresh` fails softly; the webhook retries; existing `subscriptions` rows keep working until `expires_at`.
- Refund: RevenueCat reports the new expiry, row updated, access ends.
- Same Apple ID used on two LittleHours accounts: RevenueCat's default transfer behaviour moves the subscription to the account that restored last.
- Clock: `expires_at` comes from Apple via RevenueCat, compared to database `now()`.

## Testing

- Unit tests for `getAccess()` covering each status and the switch (pure function over injected rows).
- Webhook tests: bad secret 401, unknown user ignored, upsert from a mocked REST response.
- Route test: an expired account gets 402 on POST invoices and 200 on GET invoices.
- Manual: TestFlight sandbox purchase, restore, cancel, and expiry (sandbox renews every 5 minutes for a monthly product).

## Jacob's setup (outside the code)

See `SUBSCRIPTION_SETUP.md`.
