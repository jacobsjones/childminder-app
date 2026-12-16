// Unit tests for the first-run questions: answer checking, the on-phone
// draft, what the server applies, and where signed-out visitors land.
// No database or network: run with `npm run test:onboarding`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnswers, parseRate, suggestedBusinessName } from '../lib/onboarding/schema.js';
import { DRAFT_KEY, parseDraft, readDraft, saveDraft, clearDraft, readyAnswers } from '../lib/onboarding/draft.js';
import { planApply } from '../lib/onboarding/apply.js';
import { STEPS, visibleSteps, questionCount } from '../lib/onboarding/questions.js';
import { isAuthPage, signedOutDestination } from '../lib/authPaths.js';

const full = {
    name: '  Sam ',
    role: 'registered',
    defaultRate: 6.5,
    businessName: 'Sam’s Childminding',
    firstChild: { name: 'Ruby' },
    reminders: true,
};

function memoryStorage() {
    const data = new Map();
    return {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, String(v)),
        removeItem: (k) => data.delete(k),
    };
}

test('accepts a full set of answers and trims text', () => {
    const result = parseAnswers(full);
    assert.equal(result.ok, true);
    assert.equal(result.answers.name, 'Sam');
    assert.equal(result.answers.firstChild.name, 'Ruby');
});

test('only the name is required', () => {
    assert.equal(parseAnswers({ name: 'Sam' }).ok, true);
    assert.equal(parseAnswers({}).ok, false);
    assert.equal(parseAnswers({ name: '   ' }).ok, false);
    assert.equal(parseAnswers(null).ok, false);
});

test('rejects rates outside £0–£100 and more than two decimal places', () => {
    assert.equal(parseAnswers({ ...full, defaultRate: -1 }).ok, false);
    assert.equal(parseAnswers({ ...full, defaultRate: 100.01 }).ok, false);
    assert.equal(parseAnswers({ ...full, defaultRate: 6.555 }).ok, false);
    assert.equal(parseAnswers({ ...full, defaultRate: '6.50' }).ok, false);
    assert.equal(parseAnswers({ ...full, defaultRate: 0 }).ok, true);
    assert.equal(parseAnswers({ ...full, defaultRate: 7.25 }).ok, true);
});

test('rejects unknown roles and over-long text', () => {
    assert.equal(parseAnswers({ ...full, role: 'admin' }).ok, false);
    assert.equal(parseAnswers({ ...full, name: 'x'.repeat(81) }).ok, false);
    assert.equal(parseAnswers({ ...full, businessName: 'x'.repeat(121) }).ok, false);
    assert.equal(parseAnswers({ ...full, firstChild: { name: '' } }).ok, false);
});

test('drops fields it does not know, so old or tampered drafts still parse', () => {
    const result = parseAnswers({ ...full, isAdmin: true });
    assert.equal(result.ok, true);
    assert.equal('isAdmin' in result.answers, false);
});

test('reads typed rates, with or without the pound sign', () => {
    assert.equal(parseRate('6.5'), 6.5);
    assert.equal(parseRate('£6.50'), 6.5);
    assert.equal(parseRate(' 7 '), 7);
    assert.equal(parseRate('0'), 0);
    assert.equal(parseRate('100'), 100);
    assert.equal(parseRate('100.01'), null);
    assert.equal(parseRate('6.555'), null);
    assert.equal(parseRate('6,50'), null);
    assert.equal(parseRate('-1'), null);
    assert.equal(parseRate(''), null);
    assert.equal(parseRate(undefined), null);
});

test('suggests a business name from the first name', () => {
    assert.equal(suggestedBusinessName('Sam'), 'Sam’s Childminding');
    assert.equal(suggestedBusinessName('  Sam Jones '), 'Sam’s Childminding');
    assert.equal(suggestedBusinessName(''), '');
});

test('draft round-trips through storage', () => {
    const storage = memoryStorage();
    saveDraft({ step: 'rate', answers: { name: 'Sam' } }, storage);
    assert.deepEqual(readDraft(storage), { step: 'rate', ready: false, answers: { name: 'Sam' } });
    assert.ok(storage.getItem(DRAFT_KEY).includes('"v":1'));
    clearDraft(storage);
    assert.equal(readDraft(storage), null);
});

test('unreadable, foreign or other-version drafts are ignored', () => {
    assert.equal(parseDraft(null), null);
    assert.equal(parseDraft('not json'), null);
    assert.equal(parseDraft('[]'), null);
    assert.equal(parseDraft(JSON.stringify({ v: 2, step: 'rate', answers: {} })), null);
    assert.equal(parseDraft(JSON.stringify({ v: 1, step: 'rate', answers: 'x' })), null);
});

test('storage that throws (private mode, full disk) never breaks the flow', () => {
    const broken = { getItem() { throw new Error('nope'); }, setItem() { throw new Error('nope'); }, removeItem() { throw new Error('nope'); } };
    assert.equal(readDraft(broken), null);
    assert.doesNotThrow(() => saveDraft({ step: 'name', answers: {} }, broken));
    assert.doesNotThrow(() => clearDraft(broken));
    assert.equal(readDraft(undefined), null);
});

test('only a finished, valid draft is ready to send', () => {
    assert.equal(readyAnswers(null), null);
    assert.equal(readyAnswers({ step: 'rate', ready: false, answers: full }), null);
    assert.equal(readyAnswers({ step: 'account', ready: true, answers: { role: 'nanny' } }), null);
    assert.equal(readyAnswers({ step: 'account', ready: true, answers: full }).name, 'Sam');
});

test('a brand-new account gets the whole setup', () => {
    assert.equal(planApply({ hasProfile: false, hasSettings: false, childCount: 0 }), 'full');
});

test('an account that already has data only gets its profile', () => {
    assert.equal(planApply({ hasProfile: false, hasSettings: true, childCount: 0 }), 'profile-only');
    assert.equal(planApply({ hasProfile: false, hasSettings: false, childCount: 3 }), 'profile-only');
});

test('sending the same setup twice does nothing the second time', () => {
    assert.equal(planApply({ hasProfile: true, hasSettings: false, childCount: 0 }), 'skip');
    assert.equal(planApply({ hasProfile: true, hasSettings: true, childCount: 2 }), 'skip');
});

test('the reminders question is only asked in the iPhone app', () => {
    const ids = (ctx) => visibleSteps(ctx).map((s) => s.id);
    assert.ok(ids({ native: true }).includes('reminders'));
    assert.ok(!ids({ native: false }).includes('reminders'));
    assert.equal(ids({ native: true })[0], 'welcome');
    assert.equal(ids({ native: true }).at(-1), 'account');
    assert.equal(questionCount({ native: true }), questionCount({ native: false }) + 1);
});

test('every step has a unique id and a known kind', () => {
    const kinds = new Set(['welcome', 'text', 'choice', 'rate', 'child', 'reminders', 'preview', 'account']);
    assert.equal(new Set(STEPS.map((s) => s.id)).size, STEPS.length);
    for (const step of STEPS) assert.ok(kinds.has(step.kind), `${step.id} has kind ${step.kind}`);
});

test('the welcome page is open to signed-out visitors', () => {
    assert.equal(isAuthPage('/welcome'), true);
    assert.equal(isAuthPage('/children'), false);
});

test('first-time visitors go to the welcome flow, returning ones to sign-in', () => {
    assert.equal(signedOutDestination({ enabled: true, returning: false }), '/welcome');
    assert.equal(signedOutDestination({ enabled: true, returning: true }), '/sign-in');
});

test('with onboarding switched off, everyone goes to sign-in as before', () => {
    assert.equal(signedOutDestination({ enabled: false, returning: false }), '/sign-in');
    assert.equal(signedOutDestination({ enabled: false, returning: true }), '/sign-in');
});
