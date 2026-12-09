// Request header carrying a fresh Sign in with Apple authorization code from
// the iOS app to account deletion (see lib/appleRevoke.js). Kept apart so
// client code can import it without the server-only revoke code.
export const APPLE_CODE_HEADER = 'x-apple-authorization-code';
