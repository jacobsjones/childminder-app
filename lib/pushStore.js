import { sql } from '@vercel/postgres';

// iPhones that asked for push notifications, one row per device token. A
// token belongs to whoever last signed in on that phone. Rows go when the
// account is deleted (cascade), on sign-out, or when APNs says the token is dead.

let tableReady = null;

/** Creates the table on first use, so push works without a manual migration. */
export function ensurePushTable() {
    tableReady ??= sql`
        CREATE TABLE IF NOT EXISTS push_devices (
            token TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
            invoice_reminders BOOLEAN NOT NULL DEFAULT TRUE,
            payment_reminders BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    `.then(() => sql`CREATE INDEX IF NOT EXISTS push_devices_user_id_idx ON push_devices(user_id)`)
        .catch((error) => { tableReady = null; throw error; });
    return tableReady;
}

const toDevice = (row) => row && ({
    invoiceReminders: row.invoice_reminders,
    paymentReminders: row.payment_reminders,
});

/** Saves the token for this user (taking it over from any other account) and returns its preferences. */
export async function registerDevice(userId, token) {
    await ensurePushTable();
    const { rows } = await sql`
        INSERT INTO push_devices (token, user_id)
        VALUES (${token}, ${userId})
        ON CONFLICT (token) DO UPDATE SET
            user_id = EXCLUDED.user_id,
            invoice_reminders = CASE WHEN push_devices.user_id = EXCLUDED.user_id THEN push_devices.invoice_reminders ELSE TRUE END,
            payment_reminders = CASE WHEN push_devices.user_id = EXCLUDED.user_id THEN push_devices.payment_reminders ELSE TRUE END,
            updated_at = now()
        RETURNING invoice_reminders, payment_reminders
    `;
    return toDevice(rows[0]);
}

/** Changes which reminders this device gets. Returns null when the token isn't this user's. */
export async function updateDevicePrefs(userId, token, { invoiceReminders, paymentReminders }) {
    await ensurePushTable();
    const { rows } = await sql`
        UPDATE push_devices SET
            invoice_reminders = COALESCE(${invoiceReminders ?? null}::boolean, invoice_reminders),
            payment_reminders = COALESCE(${paymentReminders ?? null}::boolean, payment_reminders),
            updated_at = now()
        WHERE token = ${token} AND user_id = ${userId}
        RETURNING invoice_reminders, payment_reminders
    `;
    return toDevice(rows[0]) || null;
}

export async function removeDevice(userId, token) {
    await ensurePushTable();
    await sql`DELETE FROM push_devices WHERE token = ${token} AND user_id = ${userId}`;
}

export async function deviceTokensForUser(userId) {
    await ensurePushTable();
    const { rows } = await sql`SELECT token FROM push_devices WHERE user_id = ${userId}`;
    return rows.map((row) => row.token);
}

export async function removeDeadTokens(tokens) {
    if (!tokens.length) return;
    await ensurePushTable();
    await sql.query('DELETE FROM push_devices WHERE token = ANY($1::text[])', [tokens]);
}

/** For lib/reminders.js: run SQL with $1 parameters and get rows back. */
export async function pushQuery(text, params) {
    await ensurePushTable();
    const { rows } = await sql.query(text, params);
    return rows;
}
