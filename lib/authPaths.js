// Pages anyone can open while signed out, shown without the app's navigation
// or assistant. Everything else needs an account. The privacy and support
// pages must be public: Apple's reviewers and App Store visitors open them.
// /welcome is the first-run questions (switched by ONBOARDING_ENABLED).
export const AUTH_PAGES = ['/welcome', '/sign-in', '/sign-up', '/forgot-password', '/privacy', '/support'];

export const isAuthPage = (pathname) => AUTH_PAGES.includes(pathname);

// Set in the browser once someone has been signed in on it, so after a
// sign-out they are sent to sign-in rather than through the questions again.
export const RETURNING_COOKIE = 'lh_returning';

/** The first-run questions are live only when ONBOARDING_ENABLED is "true". */
export const onboardingEnabled = () => process.env.ONBOARDING_ENABLED === 'true';

/** Where a signed-out visitor to an app page is sent. */
export function signedOutDestination({ enabled, returning }) {
    return enabled && !returning ? '/welcome' : '/sign-in';
}
