import { importPKCS8, SignJWT } from 'jose';

// Sign in with Apple stays switched off until it is configured, so a
// half-finished Apple setup hides the button instead of breaking it.
//
// The iPhone app's native sheet needs the Team ID, a Sign in with Apple key
// and the app's bundle id. The website's redirect flow also needs a
// Services ID (APPLE_CLIENT_ID); without one, only the app shows the button.
export function isAppleConfigured() {
    return Boolean(
        process.env.APPLE_TEAM_ID &&
        process.env.APPLE_KEY_ID &&
        process.env.APPLE_PRIVATE_KEY &&
        process.env.APPLE_APP_BUNDLE_IDENTIFIER
    );
}

/** Whether the website (not only the iPhone app) can offer Sign in with Apple. */
export function isAppleWebConfigured() {
    return isAppleConfigured() && Boolean(process.env.APPLE_CLIENT_ID);
}

/** The Services ID when there is one, else the app's bundle id. */
export function appleClientId() {
    return process.env.APPLE_CLIENT_ID || process.env.APPLE_APP_BUNDLE_IDENTIFIER;
}

// Vercel stores multi-line values as-is, but a key pasted on one line
// arrives with literal "\n" sequences.
function applePrivateKey() {
    return process.env.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n');
}

// Apple wants a short-lived JWT as the client secret instead of a fixed
// string. It may not be valid for more than six months. Its subject is the
// client the tokens belong to: the Services ID for the website's redirect
// flow, the bundle id for the native iOS sheet.
export async function generateAppleClientSecret(clientId = appleClientId()) {
    const key = await importPKCS8(applePrivateKey(), 'ES256');
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({})
        .setProtectedHeader({ alg: 'ES256', kid: process.env.APPLE_KEY_ID })
        .setIssuer(process.env.APPLE_TEAM_ID)
        .setSubject(clientId)
        .setAudience('https://appleid.apple.com')
        .setIssuedAt(now)
        .setExpirationTime(now + 180 * 24 * 60 * 60)
        .sign(key);
}

/** The `socialProviders` entry for Better Auth, empty when Apple is not set up. */
export function appleSocialProviders() {
    if (!isAppleConfigured()) return {};
    return {
        apple: async () => ({
            // Services ID: used by the website's redirect flow (the bundle id
            // stands in when there is none, and only the app signs in)
            clientId: appleClientId(),
            clientSecret: await generateAppleClientSecret(),
            // Bundle id: the audience of tokens from the native iOS sheet
            appBundleIdentifier: process.env.APPLE_APP_BUNDLE_IDENTIFIER,
        }),
    };
}
