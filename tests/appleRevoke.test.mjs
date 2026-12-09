// Unit tests for revoking Sign in with Apple on account deletion.
// No database or network: run with `npm run test:apple-revoke`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revokeAppleAccess } from '../lib/appleRevoke.js';

process.env.APPLE_CLIENT_ID = 'com.example.web';
process.env.APPLE_APP_BUNDLE_IDENTIFIER = 'com.example.app';

function fakeApple({ tokenStatus = 200, revokeStatus = 200, tokens = { refresh_token: 'native-refresh', access_token: 'native-access' } } = {}) {
    const calls = [];
    const fetchImpl = async (url, init) => {
        const form = Object.fromEntries(new URLSearchParams(init.body));
        calls.push({ url, form });
        const status = url.endsWith('/auth/token') ? tokenStatus : revokeStatus;
        return {
            ok: status === 200,
            status,
            json: async () => tokens,
            text: async () => 'error body',
        };
    };
    return { calls, fetchImpl };
}

const rowsQuery = (rows) => async () => ({ rows });
const base = { userId: 'u1', configured: true, clientSecretFor: async (id) => `secret-for-${id}` };

test('revokes the refresh token the website flow stored, as the Services ID', async () => {
    const apple = fakeApple();
    const n = await revokeAppleAccess({ ...base, query: rowsQuery([{ refreshToken: 'web-refresh', accessToken: 'web-access' }]), fetchImpl: apple.fetchImpl });
    assert.equal(n, 1);
    assert.equal(apple.calls.length, 1);
    assert.match(apple.calls[0].url, /\/auth\/revoke$/);
    assert.deepEqual(apple.calls[0].form, {
        client_id: 'com.example.web',
        client_secret: 'secret-for-com.example.web',
        token: 'web-refresh',
        token_type_hint: 'refresh_token',
    });
});

test('exchanges a native authorization code as the bundle id, then revokes its refresh token', async () => {
    const apple = fakeApple();
    const n = await revokeAppleAccess({ ...base, authorizationCode: 'code123', query: rowsQuery([{ refreshToken: null, accessToken: null }]), fetchImpl: apple.fetchImpl });
    assert.equal(n, 1);
    assert.equal(apple.calls.length, 2);
    assert.match(apple.calls[0].url, /\/auth\/token$/);
    assert.deepEqual(apple.calls[0].form, {
        client_id: 'com.example.app',
        client_secret: 'secret-for-com.example.app',
        code: 'code123',
        grant_type: 'authorization_code',
    });
    assert.match(apple.calls[1].url, /\/auth\/revoke$/);
    assert.equal(apple.calls[1].form.client_id, 'com.example.app');
    assert.equal(apple.calls[1].form.token, 'native-refresh');
    assert.equal(apple.calls[1].form.token_type_hint, 'refresh_token');
});

test('does nothing for a user without Sign in with Apple, even if a code is sent', async () => {
    const apple = fakeApple();
    const n = await revokeAppleAccess({ ...base, authorizationCode: 'code123', query: rowsQuery([]), fetchImpl: apple.fetchImpl });
    assert.equal(n, 0);
    assert.equal(apple.calls.length, 0);
});

test('does nothing when Apple is not configured', async () => {
    const apple = fakeApple();
    const n = await revokeAppleAccess({ ...base, configured: false, query: rowsQuery([{ refreshToken: 'x' }]), fetchImpl: apple.fetchImpl });
    assert.equal(n, 0);
    assert.equal(apple.calls.length, 0);
});

test('never throws: Apple errors and database errors are logged and deletion goes ahead', async () => {
    const originalError = console.error;
    console.error = () => {};
    try {
        const failing = fakeApple({ tokenStatus: 400, revokeStatus: 500 });
        const n = await revokeAppleAccess({ ...base, authorizationCode: 'bad', query: rowsQuery([{ refreshToken: 'web-refresh' }]), fetchImpl: failing.fetchImpl });
        assert.equal(n, 0);
        const dbDown = await revokeAppleAccess({ ...base, query: async () => { throw new Error('db down'); }, fetchImpl: failing.fetchImpl });
        assert.equal(dbDown, 0);
    } finally {
        console.error = originalError;
    }
});
