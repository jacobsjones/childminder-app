import { parseAnswers } from './schema.js';

// The answers so far, kept on the phone (localStorage) until the account
// exists. Saved after every answer so the flow resumes where it was left.
// Nothing here reaches the server until the account step.

export const DRAFT_KEY = 'lh.onboarding.v1';
const VERSION = 1;

const defaultStorage = () => (typeof window === 'undefined' ? undefined : window.localStorage);

/** The draft in a stored string, or null when missing, unreadable or another version. */
export function parseDraft(text) {
    if (!text) return null;
    try {
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
        if (data.v !== VERSION || typeof data.step !== 'string') return null;
        if (!data.answers || typeof data.answers !== 'object' || Array.isArray(data.answers)) return null;
        return { step: data.step, ready: data.ready === true, answers: data.answers };
    } catch {
        return null;
    }
}

// Storage can be missing or throw (private browsing, a full disk): the flow
// must keep working, it just won't resume after the app is closed.
export function readDraft(storage = defaultStorage()) {
    try {
        return parseDraft(storage?.getItem(DRAFT_KEY));
    } catch {
        return null;
    }
}

export function saveDraft({ step, ready = false, answers }, storage = defaultStorage()) {
    try {
        storage?.setItem(DRAFT_KEY, JSON.stringify({ v: VERSION, step, ready, answers }));
    } catch {
        // Not saved; the answers still live in the page.
    }
}

export function clearDraft(storage = defaultStorage()) {
    try {
        storage?.removeItem(DRAFT_KEY);
    } catch {
        // Nothing to do.
    }
}

/** The checked answers of a finished draft, or null when it isn't ready to send. */
export function readyAnswers(draft) {
    if (!draft?.ready) return null;
    const result = parseAnswers(draft.answers);
    return result.ok ? result.answers : null;
}
