import { z } from 'zod';

// The answers a new user gives in the first-run questions (app/welcome).
// Shared by the flow on the phone and by POST /api/onboarding, which
// checks them again before anything is saved. Only the name is required:
// every other question can be skipped.

export const ROLES = ['registered', 'nanny', 'assistant', 'other'];

const text = (max) => z.string().trim().min(1).max(max);
const pounds = z.number()
    .min(0)
    .max(100)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'At most two decimal places');

export const answersSchema = z.object({
    name: text(80),
    role: z.enum(ROLES).optional(),
    defaultRate: pounds.optional(),
    businessName: text(120).optional(),
    firstChild: z.object({ name: text(80) }).optional(),
    reminders: z.boolean().optional(),
});

/** { ok: true, answers } with text trimmed and unknown fields dropped, or { ok: false }. */
export function parseAnswers(input) {
    const result = answersSchema.safeParse(input);
    return result.success ? { ok: true, answers: result.data } : { ok: false, issues: result.error.issues };
}

/** "Sam’s Childminding" from "Sam Jones"; empty when there is no name yet. */
export function suggestedBusinessName(name) {
    const first = String(name || '').trim().split(/\s+/)[0];
    return first ? `${first}’s Childminding` : '';
}

/** A rate in pounds as typed ("6.5", "£6.50"), or null when it isn't one up to £100. */
export function parseRate(text) {
    const cleaned = String(text ?? '').replace(/[£\s]/g, '');
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return n <= 100 ? n : null;
}
