# Push notifications, share sheet and haptics (iOS app)

The iPhone app has three features the website doesn't, which also helps with
App Store guideline 4.2 ("more than a repackaged website"):

- **Reminder notifications.** Settings > Notifications (only shown in the app).
  - *Invoice reminders*, on the 1st of the month: which children had hours last
    month but have no invoice for it yet.
  - *Payment reminders*, on Mondays: invoices still unpaid 14 days after sending.
  - Tapping a reminder opens Finances. "Send a test notification" checks the setup.
- **iOS share sheet for invoice PDFs.** In the app, "Download" becomes "Share"
  (preview and history), opening Mail, Messages, WhatsApp, Files, Print, AirDrop.
- **Haptics** when hours are saved, an invoice is sent or marked paid, a send
  fails, and when the voice assistant starts listening.

## One-time setup

### 1. Apple Developer account

1. **Certificates, Identifiers & Profiles > Identifiers > com.jacobjones.littlehours**:
   tick **Push Notifications** and save. (No certificate is needed; we use a key.)
2. **Profiles**: the *LittleHours App Store* profile becomes invalid after the
   capability change. Edit it, save it to regenerate, download it, and replace it
   in **Codemagic > Team settings > Code signing identities > iOS provisioning
   profiles** (the same as you did for Sign in with Apple). Without this the
   build fails with a message about `aps-environment`.
3. **Keys > +**: name it "LittleHours APNs", tick **Apple Push Notifications
   service (APNs)**, choose *Sandbox & Production*, continue and register.
   Download the `.p8` file (Apple only lets you download it once) and note the
   **Key ID**. Your **Team ID** is shown at the top right of the page.

### 2. Vercel environment variables (Production)

| Name | Value |
| --- | --- |
| `APNS_KEY_ID` | the Key ID from step 1.3 |
| `APNS_PRIVATE_KEY` | the whole contents of the `.p8` file, including the BEGIN/END lines |
| `APNS_TEAM_ID` | your Team ID (10 characters, top right of the Apple Developer site). Only optional if `APPLE_TEAM_ID` is set in Production |
| `CRON_SECRET` | a long random string, e.g. `openssl rand -hex 32` |

Tick the **Production** environment for each one, then redeploy (Deployments > latest > Redeploy) so the variables take effect. `vercel.json` schedules
`/api/cron/reminders` daily at 08:00 UTC (8am in winter, 9am in summer; on
Vercel's Hobby plan it can run any time within that hour). Vercel sends
`CRON_SECRET` with each call; without it the route answers 401.

The `push_devices` table is created automatically the first time it's used.
`npm run db:migrate` also creates it.

### 3. Build and try it

1. Rebuild in Codemagic and install the TestFlight build.
2. Settings > Notifications > **Turn on reminders**, allow, then **Send a test
   notification**. Put the app in the background to see it as a banner.
3. Finances > a past invoice > **Share**: the iOS share sheet should open.

To send today's reminders straight away (to everyone with reminders on, so
only do this when you mean it):

```sh
curl -H "Authorization: Bearer $CRON_SECRET" "https://childminder-app.vercel.app/api/cron/reminders?force=1"
```

## How it fits together

- `@capacitor/push-notifications` asks for permission and gets the APNs token;
  `AppDelegate.swift` forwards the token to it. `lib/nativePush.js` posts the
  token to `/api/push/devices`, which stores it in `push_devices` with the
  reminder choices. Sign-out deletes the row; account deletion cascades.
- `lib/apns.js` sends over HTTP/2 to APNs with a JWT signed by the `.p8` key.
  Tokens Apple reports as dead (410 / BadDeviceToken) are deleted.
- `lib/reminders.js` decides what is due in UK time and builds the messages.
- `App.entitlements` sets `aps-environment` to `production`, which is what
  TestFlight and App Store builds use. A build run from Xcode onto a phone uses
  the sandbox: set `APNS_ENVIRONMENT=sandbox` to test one.
- Share: `lib/nativeShare.js` writes the PDF to the app's cache folder with
  `@capacitor/filesystem` and opens it with `@capacitor/share`.

Tests: `npm run test:push` (no database or network).

## For App Review

Worth listing in the review notes: native push reminders (Settings >
Notifications), the native share sheet for invoice PDFs, native voice input,
native Sign in with Apple, and haptic feedback.
