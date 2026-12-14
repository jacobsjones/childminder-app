# Subscription setup (v1.2)

Things only Jacob can do. Do steps 1 to 4 any time; the code needs them before testing.

1. **App Store Connect > Business:** sign the Paid Applications agreement and add bank and tax details. Purchases don't work, even in TestFlight, until this is active.
2. **Small Business Program:** apply at developer.apple.com/app-store/small-business-program (Apple's cut drops from 30% to 15%).
3. **Create the subscription:** App Store Connect > LittleHours > Subscriptions. Group "LittleHours", product ID `littlehours.monthly`, 1 month, price £4.99 (UK), display name and description, review screenshot of the Settings > Subscription screen. No introductory offer.
4. **RevenueCat:** create a free account and project, add the iOS app (bundle ID `com.jacobjones.littlehours`), upload an App Store Connect in-app purchase key (.p8) and the App-Specific Shared Secret. Create entitlement `pro`, attach `littlehours.monthly`, and an offering `default` with that package.
5. **Vercel env (Production):** `REVENUECAT_SECRET_KEY` (secret API key), `REVENUECAT_WEBHOOK_SECRET` (any long random string), `NEXT_PUBLIC_REVENUECAT_IOS_KEY` (public Apple API key). Leave `SUBSCRIPTIONS_ENABLED` unset until release day.
6. **RevenueCat webhook:** URL `https://childminder-app.vercel.app/api/billing/revenuecat`, Authorization header = the `REVENUECAT_WEBHOOK_SECRET` value.
7. **Release day:** run `scripts/comp-existing-accounts.mjs` against production, set `SUBSCRIPTIONS_ENABLED=true`, redeploy, then submit the new iPhone build with the subscription attached to the version (Apple reviews the first subscription together with an app version).
