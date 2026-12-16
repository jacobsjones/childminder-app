# First-run questions (v1.1)

New visitors see a short set of questions at `/welcome` before making an
account, one per screen, then a preview of their first invoice, then the
account step (Sign in with Apple or email). Their answers fill in Settings
and add their first child once the account exists.

## Switching it on

The whole flow is off until the Vercel environment variable
`ONBOARDING_ENABLED` is `true`. While it is off, the app behaves exactly as
v1.0: signed-out visitors go to `/sign-in`, and `/welcome` redirects there.

Vercel reads environment variables at deploy time, so **redeploy after
changing it** (Deployments, the latest one, Redeploy).

Because the iPhone app shows the live site, turning this on changes the app
for everyone at once, including during an App Store review. Turn it on only
for the v1.1 review and release, never while a different version is in
review. See the App Store notes in the plan:
https://claude.ai/artifact/YTcJTU2Zczddpy9cfVTVRF

## Database

Nothing to run by hand. The first save creates the `user_profiles` table and
the `settings.default_rate` column (`lib/profileStore.js`), the same way push
reminders create `push_devices`. `npm run db:migrate` also creates them.

## How it works

- Questions are defined in `lib/onboarding/questions.js`. Add, remove or
  reorder a step there. The reminders step only shows in the iPhone app.
- Answers are saved on the phone after each step (`localStorage` key
  `lh.onboarding.v1`), so closing the app resumes where they were.
- After sign-up, `finishOnboarding()` (`lib/onboarding/finish.js`) sends the
  answers to `POST /api/onboarding`, clears them from the phone, and asks
  for notification permission if they chose reminders.
  `components/onboarding/OnboardingFinisher.js` does the same on any
  signed-in page, which covers the web Sign in with Apple redirect and
  retries after a failed save.
- The server applies the answers in full only to a brand-new account (no
  settings, children or profile). An account that already has data keeps it;
  only the "which best describes you" answer is saved. A repeat does nothing.
- Once a browser has been signed in, the `lh_returning` cookie sends it to
  `/sign-in` after a sign-out instead of through the questions again.

## Voice answers

Every question has a large mic button above the text box, using the same
speech input as the assistant (`components/useSpeechInput.js`: iOS speech
recognition in the app, the Web Speech API in browsers that have it). The
first tap asks for microphone and speech permission. What was heard is read
by `lib/onboarding/voice.js` ("six pounds fifty" becomes £6.50, "I'm a
nanny" picks Nanny). If it can't tell, the screen says what it heard and
the person can try again or type. Where voice isn't available the mic is
hidden and the keyboard opens as usual.

## Testing on a phone

- To see the questions again on a test phone: sign out, then in Safari's Web
  Inspector run `localStorage.removeItem('lh.onboarding.v1')` and delete the
  `lh_returning` cookie, or delete and reinstall the app.
- `npm run test:onboarding`: answers, draft, routing rules and reading spoken answers (no database).
- `npm run test:onboarding-db` with `TEST_POSTGRES_URL` set to a throwaway
  local Postgres: the save itself. It drops and recreates tables, so never
  point it at Neon.
