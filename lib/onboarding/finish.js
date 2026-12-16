'use client';
import { RETURNING_COOKIE } from '@/lib/authPaths';
import { clearDraft, readDraft, readyAnswers } from '@/lib/onboarding/draft';
import { enablePush, pushAvailable } from '@/lib/nativePush';

/** Remember that this browser has had an account, so sign-outs go to sign-in. */
export function markReturning() {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${RETURNING_COOKIE}=1; Path=/; Max-Age=63072000; SameSite=Lax${secure}`;
}

/**
 * Run once signed in. Sends a finished first-run draft to the server, clears
 * it, and turns on reminders if they asked for them. Returns what the server
 * applied ('full', 'profile-only', 'skip'), or null when there was nothing
 * to send. Throws on a network or server error so the draft is kept and the
 * next app open tries again.
 */
export async function finishOnboarding() {
    markReturning();
    const draft = readDraft();
    const answers = readyAnswers(draft);
    if (!answers) return null;

    const response = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(answers),
    });
    // Answers the server can't read will never succeed: drop them.
    if (response.status === 400) {
        clearDraft();
        return null;
    }
    if (!response.ok) throw new Error(`Saving the setup failed (${response.status})`);
    const { applied } = await response.json();
    clearDraft();

    if (answers.reminders && pushAvailable()) {
        try {
            await enablePush();
        } catch (error) {
            console.error('[Onboarding] Turning on reminders failed:', error);
        }
    }
    return applied;
}
