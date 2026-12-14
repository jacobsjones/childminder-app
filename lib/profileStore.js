import { db, sql } from '@vercel/postgres';
import { planApply } from '@/lib/onboarding/apply';

// What a new user said about themselves in the first-run questions
// (app/welcome), and the usual hourly rate new children start on.

let tablesReady = null;

/**
 * Creates the table and column on first use, so no manual migration is
 * needed. `run` is the tagged-template query function (tests pass their own).
 */
export function ensureProfileTables(run = sql) {
    tablesReady ??= (async () => {
        await run`
            CREATE TABLE IF NOT EXISTS user_profiles (
                user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
                role TEXT,
                onboarding_version INTEGER NOT NULL DEFAULT 1,
                completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        `;
        await run`ALTER TABLE settings ADD COLUMN IF NOT EXISTS default_rate DECIMAL(10,2)`;
    })().catch((error) => { tablesReady = null; throw error; });
    return tablesReady;
}

/** 'registered', 'nanny', 'assistant', 'other', or null when never answered. */
export async function getProfileRole(userId) {
    await ensureProfileTables();
    const { rows } = await sql`SELECT role FROM user_profiles WHERE user_id = ${userId}`;
    return rows[0]?.role ?? null;
}

/**
 * Saves checked first-run answers for a user, in one transaction, and
 * returns what was done: 'full', 'profile-only' or 'skip' (see planApply).
 * The profile row is inserted first: if it already exists, a repeat or a
 * request racing this one has done the work, so nothing else happens.
 * `connect` returns a client with a .sql tagged template (tests pass their own).
 */
export async function applyOnboarding(userId, answers, { connect = () => db.connect(), ensure = ensureProfileTables } = {}) {
    await ensure();
    const client = await connect();
    try {
        await client.sql`BEGIN`;
        const inserted = await client.sql`
            INSERT INTO user_profiles (user_id, role) VALUES (${userId}, ${answers.role ?? null})
            ON CONFLICT (user_id) DO NOTHING
            RETURNING user_id
        `;
        const { rows: [existing] } = await client.sql`
            SELECT
                EXISTS (SELECT 1 FROM settings WHERE user_id = ${userId}) AS has_settings,
                (SELECT COUNT(*) FROM children WHERE user_id = ${userId})::int AS child_count
        `;
        const mode = planApply({
            hasProfile: inserted.rowCount === 0,
            hasSettings: existing.has_settings,
            childCount: existing.child_count,
        });

        if (mode === 'full') {
            const rate = answers.defaultRate ?? null;
            await client.sql`
                INSERT INTO settings (user_id, business_name, provider_name, default_rate)
                VALUES (${userId}, ${answers.businessName ?? ''}, ${answers.name}, ${rate})
                ON CONFLICT (user_id) DO NOTHING
            `;
            if (answers.firstChild) {
                await client.sql`
                    INSERT INTO children (user_id, name, rate, email, active)
                    VALUES (${userId}, ${answers.firstChild.name}, ${rate ?? 0}, '', TRUE)
                `;
            }
            // Apple sign-ins can arrive without a name; use the one they typed.
            await client.sql`UPDATE "user" SET name = ${answers.name} WHERE id = ${userId} AND COALESCE(TRIM(name), '') = ''`;
        }

        await client.sql`COMMIT`;
        return mode;
    } catch (error) {
        try {
            await client.sql`ROLLBACK`;
        } catch {
            // Keep the original error.
        }
        throw error;
    } finally {
        client.release();
    }
}
