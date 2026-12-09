import { formatMonthKey } from './monthHelper.js';

// The daily reminder run (app/api/cron/reminders). It decides what is due
// today in UK time, finds who needs telling, and sends the notifications.

const TIME_ZONE = 'Europe/London';
// An invoice still unpaid after this many days counts as one to chase.
export const UNPAID_AFTER_DAYS = 14;

/** Today's date in the UK: { year, month (1-12), day, weekday ('Mon'…) }. */
export function ukDateParts(now = new Date()) {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' })
            .formatToParts(now)
            .map(({ type, value }) => [type, value])
    );
    return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), weekday: parts.weekday };
}

/** Invoice reminders go on the 1st of the month; payment reminders on Mondays. */
export function remindersDue(parts) {
    return { invoices: parts.day === 1, payments: parts.weekday === 'Mon' };
}

/** 'YYYY-MM' of the month before the given one. */
export function previousMonthKey({ year, month }) {
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    return `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
}

function listNames(names) {
    const shown = names.slice(0, 3);
    const more = names.length - shown.length;
    if (more > 0) return `${shown.join(', ')} and ${more} more`;
    if (shown.length === 1) return shown[0];
    return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/** The "time to invoice" notification, or null when nobody needs invoicing. */
export function invoiceReminderMessage(monthKey, childNames) {
    if (!childNames.length) return null;
    const monthName = formatMonthKey(monthKey).split(' ')[0];
    const who = childNames.length === 1 ? '1 child has' : `${childNames.length} children have`;
    return {
        title: `Time to send ${monthName}’s invoices`,
        body: `${who} hours in ${monthName} and no invoice yet: ${listNames(childNames)}.`,
        url: '/finances',
        threadId: 'invoices',
    };
}

const pounds = (amount) => `£${amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The "payments to chase" notification, or null when nothing is overdue. */
export function paymentReminderMessage(count, total) {
    if (!count) return null;
    const what = count === 1 ? '1 invoice is' : `${count} invoices are`;
    return {
        title: 'Payments to chase',
        body: `${what} still awaiting payment after two weeks (${pounds(total)} in total).`,
        url: '/finances',
        threadId: 'payments',
    };
}

// Children with hours in the month and no invoice for it, for users who
// have a phone with invoice reminders on.
const INVOICE_SQL = `
    SELECT c.user_id, c.name
    FROM children c
    WHERE c.user_id IN (SELECT user_id FROM push_devices WHERE invoice_reminders)
      AND EXISTS (SELECT 1 FROM attendance a WHERE a.child_id = c.id AND a.date LIKE $1)
      AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.child_id = c.id AND i.period = $2)
    ORDER BY c.user_id, c.name`;

const PAYMENT_SQL = `
    SELECT user_id, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::float AS total
    FROM invoices
    WHERE status <> 'Paid'
      AND date_sent < now() - make_interval(days => $1)
      AND user_id IN (SELECT user_id FROM push_devices WHERE payment_reminders)
    GROUP BY user_id`;

const TOKENS_SQL = (column) => `SELECT user_id, token FROM push_devices WHERE ${column} AND user_id = ANY($1::text[])`;

/**
 * Works out today's reminders and sends them. Dependencies are injected so
 * tests need no database or network:
 * - query(text, params) returns rows
 * - send(tokens, notification) returns sendPush-style results
 * - removeDead(tokens) forgets tokens APNs refused for good
 * `force` sends both kinds whatever the date (for trying it out).
 */
export async function runReminders({ now = new Date(), query, send, removeDead, force = false }) {
    const parts = ukDateParts(now);
    const due = force ? { invoices: true, payments: true } : remindersDue(parts);
    const messages = []; // { userId, column, notification }

    if (due.invoices) {
        const monthKey = previousMonthKey(parts);
        const rows = await query(INVOICE_SQL, [`${monthKey}-%`, formatMonthKey(monthKey)]);
        const byUser = new Map();
        for (const row of rows) {
            if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
            byUser.get(row.user_id).push(row.name);
        }
        for (const [userId, names] of byUser) {
            const notification = invoiceReminderMessage(monthKey, names);
            if (notification) messages.push({ userId, column: 'invoice_reminders', notification });
        }
    }

    if (due.payments) {
        const rows = await query(PAYMENT_SQL, [UNPAID_AFTER_DAYS]);
        for (const row of rows) {
            const notification = paymentReminderMessage(Number(row.count), Number(row.total));
            if (notification) messages.push({ userId: row.user_id, column: 'payment_reminders', notification });
        }
    }

    let sent = 0;
    let failed = 0;
    const dead = [];
    for (const column of ['invoice_reminders', 'payment_reminders']) {
        const forColumn = messages.filter((message) => message.column === column);
        if (!forColumn.length) continue;
        const tokenRows = await query(TOKENS_SQL(column), [forColumn.map((message) => message.userId)]);
        for (const { userId, notification } of forColumn) {
            const tokens = tokenRows.filter((row) => row.user_id === userId).map((row) => row.token);
            const results = await send(tokens, notification);
            for (const result of results) {
                if (result.ok) sent += 1;
                else failed += 1;
                if (result.dead) dead.push(result.token);
            }
        }
    }
    if (dead.length) await removeDead(dead);

    return { date: `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`, due, messages: messages.length, sent, failed, removed: dead.length };
}
