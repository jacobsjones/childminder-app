// Which Sign in with Apple flows are switched on by the Vercel settings.
// Run with `npm run test:apple-revoke`.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { isAppleConfigured, isAppleWebConfigured, appleClientId } from '../lib/appleAuth.js';

const NATIVE = {
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_KEY_ID: 'KEY1234567',
    APPLE_PRIVATE_KEY: 'pem',
    APPLE_APP_BUNDLE_IDENTIFIER: 'com.example.app',
};

beforeEach(() => {
    for (const name of [...Object.keys(NATIVE), 'APPLE_CLIENT_ID']) delete process.env[name];
});

test('the iPhone app’s Apple button needs no Services ID', () => {
    Object.assign(process.env, NATIVE);
    assert.equal(isAppleConfigured(), true);
    assert.equal(isAppleWebConfigured(), false);
    assert.equal(appleClientId(), 'com.example.app');
});

test('the website’s Apple button also needs the Services ID', () => {
    Object.assign(process.env, NATIVE, { APPLE_CLIENT_ID: 'com.example.web' });
    assert.equal(isAppleConfigured(), true);
    assert.equal(isAppleWebConfigured(), true);
    assert.equal(appleClientId(), 'com.example.web');
});

test('any missing native value turns Apple off', () => {
    for (const missing of Object.keys(NATIVE)) {
        for (const [name, value] of Object.entries(NATIVE)) {
            if (name === missing) delete process.env[name];
            else process.env[name] = value;
        }
        assert.equal(isAppleConfigured(), false, `without ${missing}`);
        assert.equal(isAppleWebConfigured(), false, `without ${missing}`);
    }
});
