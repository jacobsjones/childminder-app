// Unit tests for the daily invoice and payment reminders.
// No database or network: run with `npm run test:push`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    ukDateParts, remindersDue, previousMonthKey,
    invoiceReminderMessage, paymentReminderMessage, runReminders,
} from '../lib/reminders.js';

test('uses the UK date, not UTC', () => {
    // 23:30 UTC on 31 May is 00:30 on 1 June in London (BST)
    assert.deepEqual(ukDateParts(new Date('2026-05-31T23:30:00Z')), { year: 2026, month: 6, day: 1, weekday: 'Mon' });
});

test('invoice reminders on the 1st, payment reminders on Mondays', () => {
    assert.deepEqual(remindersDue({ day: 1, weekday: 'Tue' }), { invoices: true, payments: false });
    assert.deepEqual(remindersDue({ day: 7, weekday: 'Mon' }), { invoices: false, payments: true });
    assert.deepEqual(remindersDue({ day: 9, weekday: 'Wed' }), { invoices: false, payments: false });
});

test('previous month wraps the year', () => {
    assert.equal(previousMonthKey({ year: 2027, month: 1 }), '2026-12');
    assert.equal(previousMonthKey({ year: 2026, month: 10 }), '2026-09');
});

test('invoice message names up to three children', () => {
    assert.equal(invoiceReminderMessage('2026-11', []), null);
    const one = invoiceReminderMessage('2026-11', ['Amelia']);
    assert.equal(one.title, 'Time to send November’s invoices');
    assert.equal(one.body, '1 child has hours in November and no invoice yet: Amelia.');
    assert.equal(one.url, '/finances');
    assert.equal(
        invoiceReminderMessage('2026-11', ['Amelia', 'Jack']).body,
        '2 children have hours in November and no invoice yet: Amelia and Jack.'
    );
    assert.equal(
        invoiceReminderMessage('2026-11', ['A', 'B', 'C', 'D', 'E']).body,
        '5 children have hours in November and no invoice yet: A, B, C and 2 more.'
    );
});

test('payment message gives the count and total in pounds', () => {
    assert.equal(paymentReminderMessage(0, 0), null);
    assert.equal(paymentReminderMessage(1, 85).body, '1 invoice is still awaiting payment after two weeks (£85.00 in total).');
    assert.equal(paymentReminderMessage(3, 1420.5).body, '3 invoices are still awaiting payment after two weeks (£1,420.50 in total).');
});

function fakeDeps({ invoiceRows = [], paymentRows = [], tokenRows = [], results = {} } = {}) {
    const queries = [];
    const sent = [];
    const removed = [];
    return {
        queries, sent, removed,
        query: async (text, params) => {
            queries.push({ text, params });
            if (text.includes('FROM children')) return invoiceRows;
            if (text.includes('FROM invoices')) return paymentRows;
            if (text.includes('FROM push_devices WHERE')) {
                const column = text.includes('invoice_reminders AND') ? 'invoice_reminders' : 'payment_reminders';
                return tokenRows.filter((row) => row.column === column && params[0].includes(row.user_id));
            }
            throw new Error(`unexpected query ${text}`);
        },
        send: async (tokens, notification) => {
            sent.push({ tokens, notification });
            return tokens.map((token) => results[token] || { token, ok: true, status: 200, dead: false });
        },
        removeDead: async (tokens) => { removed.push(...tokens); },
    };
}

test('on an ordinary day nothing is queried or sent', async () => {
    const deps = fakeDeps();
    const summary = await runReminders({ ...deps, now: new Date('2026-12-09T08:00:00Z') }); // Wednesday the 9th
    assert.equal(deps.queries.length, 0);
    assert.equal(summary.messages, 0);
});

test('on the 1st, each user hears about their own uninvoiced children for last month', async () => {
    const deps = fakeDeps({
        invoiceRows: [
            { user_id: 'u1', name: 'Amelia' },
            { user_id: 'u1', name: 'Jack' },
            { user_id: 'u2', name: 'Leo' },
        ],
        tokenRows: [
            { column: 'invoice_reminders', user_id: 'u1', token: 'aa' },
            { column: 'invoice_reminders', user_id: 'u1', token: 'bb' },
            { column: 'invoice_reminders', user_id: 'u2', token: 'cc' },
        ],
    });
    const summary = await runReminders({ ...deps, now: new Date('2026-12-01T08:00:00Z') }); // Tuesday 1 Dec
    assert.deepEqual(deps.queries[0].params, ['2026-11-%', 'November 2026']);
    assert.equal(deps.sent.length, 2);
    assert.deepEqual(deps.sent[0].tokens, ['aa', 'bb']);
    assert.match(deps.sent[0].notification.body, /Amelia and Jack/);
    assert.deepEqual(deps.sent[1].tokens, ['cc']);
    assert.match(deps.sent[1].notification.body, /Leo/);
    assert.equal(summary.sent, 3);
});

test('on Monday, overdue payments are sent and dead tokens removed', async () => {
    const deps = fakeDeps({
        paymentRows: [{ user_id: 'u1', count: 2, total: '240.00' }],
        tokenRows: [
            { column: 'payment_reminders', user_id: 'u1', token: 'aa' },
            { column: 'payment_reminders', user_id: 'u1', token: 'dead' },
        ],
        results: { dead: { token: 'dead', ok: false, status: 410, reason: 'Unregistered', dead: true } },
    });
    const summary = await runReminders({ ...deps, now: new Date('2026-12-07T08:00:00Z') }); // Monday 7 Dec
    assert.deepEqual(deps.queries[0].params, [14]);
    assert.equal(deps.sent.length, 1);
    assert.equal(deps.sent[0].notification.title, 'Payments to chase');
    assert.match(deps.sent[0].notification.body, /£240\.00/);
    assert.deepEqual(deps.removed, ['dead']);
    assert.deepEqual({ sent: summary.sent, failed: summary.failed, removed: summary.removed }, { sent: 1, failed: 1, removed: 1 });
});

test('force sends both kinds on any day', async () => {
    const deps = fakeDeps();
    const summary = await runReminders({ ...deps, now: new Date('2026-12-09T08:00:00Z'), force: true });
    assert.deepEqual(summary.due, { invoices: true, payments: true });
    assert.equal(deps.queries.length, 2);
});
