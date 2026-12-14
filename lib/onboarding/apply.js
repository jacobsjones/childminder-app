/**
 * How much of a new user's first-run answers to save.
 * - 'skip': answers were already saved once (a repeat or a second device).
 * - 'profile-only': the account already has settings or children, e.g.
 *   someone ran the flow and then signed in to their existing account.
 *   Their real data is never overwritten.
 * - 'full': a brand-new account; fill in settings and the first child too.
 */
export function planApply({ hasProfile, hasSettings, childCount }) {
    if (hasProfile) return 'skip';
    if (hasSettings || childCount > 0) return 'profile-only';
    return 'full';
}
