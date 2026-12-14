// The first-run screens, in order. The flow (components/onboarding) draws
// each one from its kind, so adding, removing or reordering a question is
// an edit here. `nativeOnly` steps are shown only inside the iPhone app.
// `field` is where the answer goes in the draft's answers.

export const STEPS = [
    { id: 'welcome', kind: 'welcome' },
    {
        id: 'name',
        kind: 'text',
        field: 'name',
        question: 'First, what should we call you?',
        hint: 'This goes on the sign-off of your invoices.',
        autoComplete: 'given-name',
        maxLength: 80,
    },
    {
        id: 'role',
        kind: 'choice',
        field: 'role',
        question: (a) => `Which best describes you${a.name ? `, ${firstName(a.name)}` : ''}?`,
        options: [
            { value: 'registered', label: 'Registered childminder' },
            { value: 'nanny', label: 'Nanny' },
            { value: 'assistant', label: 'Childminding assistant' },
            { value: 'other', label: 'Something else' },
        ],
        skippable: true,
    },
    {
        id: 'rate',
        kind: 'rate',
        field: 'defaultRate',
        question: 'What’s your usual hourly rate?',
        hint: 'Every child you add starts on this rate. You can change it for each child.',
    },
    {
        id: 'business',
        kind: 'text',
        field: 'businessName',
        question: 'What name goes on your invoices?',
        hint: 'Parents see this at the top of every invoice.',
        autoComplete: 'organization',
        maxLength: 120,
        skippable: true,
    },
    {
        id: 'child',
        kind: 'child',
        field: 'firstChild',
        question: 'Who’s the first child you look after?',
        hint: 'Just a first name for now. You can add more children and parent emails any time.',
        skippable: true,
    },
    {
        id: 'reminders',
        kind: 'reminders',
        field: 'reminders',
        nativeOnly: true,
        question: 'Want a nudge on invoice day?',
        hint: 'On the 1st of the month if anyone needs invoicing, and on Mondays if a payment is overdue.',
    },
    { id: 'preview', kind: 'preview' },
    { id: 'account', kind: 'account' },
];

const NOT_QUESTIONS = new Set(['welcome', 'preview', 'account']);

export function firstName(name) {
    return String(name || '').trim().split(/\s+/)[0] || '';
}

/** The steps to show on this device. ctx: { native: boolean }. */
export function visibleSteps({ native }) {
    return STEPS.filter((step) => native || !step.nativeOnly);
}

/** How many question screens the progress bar counts. */
export function questionCount(ctx) {
    return visibleSteps(ctx).filter((step) => !NOT_QUESTIONS.has(step.kind)).length;
}

export function isQuestion(step) {
    return !NOT_QUESTIONS.has(step.kind);
}
