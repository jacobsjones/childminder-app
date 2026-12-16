// Runs the first-run save (lib/profileStore.js) against a real Postgres.
// Needs a throwaway database, never a shared one: every table it touches is
// created here. Run with:
//   TEST_POSTGRES_URL=postgres://... npm run test:onboarding-db
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { applyOnboarding, ensureProfileTables } from '../lib/profileStore.js';

const url = process.env.TEST_POSTGRES_URL;
const pool = url ? new pg.Pool({ connectionString: url }) : null;

// @vercel/postgres-style tagged template over node-postgres.
const toQuery = (strings, values) => ({
    text: strings.reduce((out, part, i) => out + part + (i < values.length ? `$${i + 1}` : ''), ''),
    values,
});
const run = (strings, ...values) => pool.query(toQuery(strings, values));
async function connect() {
    const client = await pool.connect();
    return { sql: (strings, ...values) => client.query(toQuery(strings, values)), release: () => client.release() };
}
const options = { connect, ensure: () => ensureProfileTables(run) };

let n = 0;
async function newUser(name = 'Sam Jones') {
    const id = `onb-test-${process.pid}-${++n}`;
    await run`INSERT INTO "user" (id, name) VALUES (${id}, ${name})`;
    return id;
}
const answers = { name: 'Sam', role: 'nanny', defaultRate: 6.5, businessName: 'Sam’s Childminding', firstChild: { name: 'Ruby' } };

before(async () => {
    if (!pool) return;
    // Just enough of the real schema (lib/migrate.js) for these tests.
    await run`DROP TABLE IF EXISTS user_profiles, children, settings, "user" CASCADE`;
    await run`CREATE TABLE "user" (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '')`;
    await run`CREATE TABLE children (id SERIAL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, name VARCHAR(255) NOT NULL, rate DECIMAL(10,2) DEFAULT 0, email VARCHAR(255) DEFAULT '', active BOOLEAN DEFAULT TRUE)`;
    await run`CREATE TABLE settings (id SERIAL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, business_name VARCHAR(255), provider_name VARCHAR(255))`;
    await run`CREATE UNIQUE INDEX settings_user_id_key ON settings(user_id)`;
});

after(async () => { await pool?.end(); });

const skip = !url && 'set TEST_POSTGRES_URL to a throwaway database';

test('a new account gets settings, its first child and a profile', { skip }, async () => {
    const userId = await newUser();
    assert.equal(await applyOnboarding(userId, answers, options), 'full');

    const { rows: [settings] } = await run`SELECT business_name, provider_name, default_rate FROM settings WHERE user_id = ${userId}`;
    assert.deepEqual({ ...settings, default_rate: Number(settings.default_rate) }, { business_name: 'Sam’s Childminding', provider_name: 'Sam', default_rate: 6.5 });
    const { rows: kids } = await run`SELECT name, rate FROM children WHERE user_id = ${userId}`;
    assert.deepEqual(kids.map((k) => [k.name, Number(k.rate)]), [['Ruby', 6.5]]);
    const { rows: [profile] } = await run`SELECT role FROM user_profiles WHERE user_id = ${userId}`;
    assert.equal(profile.role, 'nanny');
});

test('a second send changes nothing', { skip }, async () => {
    const userId = await newUser();
    await applyOnboarding(userId, answers, options);
    assert.equal(await applyOnboarding(userId, { ...answers, firstChild: { name: 'Leo' } }, options), 'skip');
    const { rows } = await run`SELECT COUNT(*)::int AS c FROM children WHERE user_id = ${userId}`;
    assert.equal(rows[0].c, 1);
});

test('two sends at once still add only one child', { skip }, async () => {
    const userId = await newUser();
    const results = await Promise.all([applyOnboarding(userId, answers, options), applyOnboarding(userId, answers, options)]);
    assert.deepEqual(results.sort(), ['full', 'skip']);
    const { rows } = await run`SELECT COUNT(*)::int AS c FROM children WHERE user_id = ${userId}`;
    assert.equal(rows[0].c, 1);
});

test('an account with data keeps its settings and children', { skip }, async () => {
    const userId = await newUser();
    await run`INSERT INTO settings (user_id, business_name, provider_name) VALUES (${userId}, 'Little Acorns', 'Jo')`;
    await run`INSERT INTO children (user_id, name, rate) VALUES (${userId}, 'Amelia', 7)`;

    assert.equal(await applyOnboarding(userId, answers, options), 'profile-only');

    const { rows: [settings] } = await run`SELECT business_name, provider_name, default_rate FROM settings WHERE user_id = ${userId}`;
    assert.deepEqual(settings, { business_name: 'Little Acorns', provider_name: 'Jo', default_rate: null });
    const { rows: kids } = await run`SELECT name FROM children WHERE user_id = ${userId}`;
    assert.deepEqual(kids.map((k) => k.name), ['Amelia']);
    const { rows: [profile] } = await run`SELECT role FROM user_profiles WHERE user_id = ${userId}`;
    assert.equal(profile.role, 'nanny');
});

test('fills in a blank account name but never replaces one', { skip }, async () => {
    const blank = await newUser('');
    await applyOnboarding(blank, answers, options);
    const named = await newUser('Samantha Jones');
    await applyOnboarding(named, answers, options);
    const { rows } = await run`SELECT id, name FROM "user" WHERE id IN (${blank}, ${named}) ORDER BY id`;
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.name])), { [blank]: 'Sam', [named]: 'Samantha Jones' });
});

test('skipped questions save as blanks, and no child is added', { skip }, async () => {
    const userId = await newUser();
    assert.equal(await applyOnboarding(userId, { name: 'Sam' }, options), 'full');
    const { rows: [settings] } = await run`SELECT business_name, default_rate FROM settings WHERE user_id = ${userId}`;
    assert.deepEqual(settings, { business_name: '', default_rate: null });
    const { rows } = await run`SELECT COUNT(*)::int AS c FROM children WHERE user_id = ${userId}`;
    assert.equal(rows[0].c, 0);
});

test('deleting the account removes the profile too', { skip }, async () => {
    const userId = await newUser();
    await applyOnboarding(userId, answers, options);
    await run`DELETE FROM "user" WHERE id = ${userId}`;
    const { rows } = await run`SELECT COUNT(*)::int AS c FROM user_profiles WHERE user_id = ${userId}`;
    assert.equal(rows[0].c, 0);
});
