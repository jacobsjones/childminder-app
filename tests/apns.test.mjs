// Unit tests for sending push notifications through APNs.
// No network: the HTTP/2 connection is faked. Run with `npm run test:push`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { generateKeyPair, exportPKCS8, importPKCS8, decodeProtectedHeader, decodeJwt } from 'jose';
import { apnsConfig, missingApnsVariables, normalizePrivateKey, buildPayload, isApnsConfigured, isDeadToken, resetApnsTokenCache, sendPush } from '../lib/apns.js';
import { parsePushToken } from '../lib/pushToken.js';

const { privateKey } = await generateKeyPair('ES256', { extractable: true });
const config = {
    keyId: 'KEY123',
    teamId: 'TEAM456',
    privateKey: await exportPKCS8(privateKey),
    bundleId: 'com.example.app',
    environment: 'production',
};

/** A fake http2 session. answers[token] = { status, body }. */
function fakeConnect(answers = {}) {
    const calls = { host: null, requests: [], closed: false };
    const connect = (host) => {
        calls.host = host;
        return {
            on() {},
            close() { calls.closed = true; },
            request(headers) {
                const stream = new EventEmitter();
                const token = headers[':path'].split('/').pop();
                stream.setEncoding = () => {};
                stream.setTimeout = () => {};
                stream.end = (body) => {
                    calls.requests.push({ headers, body: JSON.parse(body) });
                    const answer = answers[token] || { status: 200, body: '' };
                    setImmediate(() => {
                        stream.emit('response', { ':status': answer.status });
                        if (answer.body) stream.emit('data', answer.body);
                        stream.emit('end');
                    });
                };
                return stream;
            },
        };
    };
    return { calls, connect };
}

test('reads config from env, with the SIWA team id and bundle id as fallbacks', () => {
    const fromEnv = apnsConfig({ APNS_KEY_ID: 'K', APPLE_TEAM_ID: 'T', APNS_PRIVATE_KEY: config.privateKey, APPLE_APP_BUNDLE_IDENTIFIER: 'com.x' });
    assert.deepEqual(fromEnv, { keyId: 'K', teamId: 'T', privateKey: normalizePrivateKey(config.privateKey), bundleId: 'com.x', environment: 'production' });
    assert.equal(apnsConfig({ APNS_ENVIRONMENT: 'sandbox' }).environment, 'sandbox');
    assert.equal(isApnsConfigured(apnsConfig({})), false);
    assert.equal(isApnsConfigured(fromEnv), true);
});

test('payload carries the alert, sound and the page to open', () => {
    assert.deepEqual(buildPayload({ title: 'T', body: 'B', url: '/finances', threadId: 'invoices' }), {
        aps: { alert: { title: 'T', body: 'B' }, sound: 'default', 'thread-id': 'invoices' },
        url: '/finances',
    });
});

test('dead tokens: 410, or 400 with a token reason', () => {
    assert.equal(isDeadToken(410, 'Unregistered'), true);
    assert.equal(isDeadToken(400, 'BadDeviceToken'), true);
    assert.equal(isDeadToken(400, 'PayloadTooLarge'), false);
    assert.equal(isDeadToken(500, 'InternalServerError'), false);
});

test('sends to each token with a signed provider token and the right headers', async () => {
    resetApnsTokenCache();
    const { calls, connect } = fakeConnect({ bad: { status: 410, body: '{"reason":"Unregistered"}' } });
    const results = await sendPush(['good', 'bad'], { title: 'Hi', body: 'There', url: '/finances' }, { config, connect });

    assert.equal(calls.host, 'https://api.push.apple.com');
    assert.equal(calls.closed, true);
    assert.equal(calls.requests.length, 2);
    const { headers, body } = calls.requests[0];
    assert.equal(headers[':method'], 'POST');
    assert.equal(headers[':path'], '/3/device/good');
    assert.equal(headers['apns-topic'], 'com.example.app');
    assert.equal(headers['apns-push-type'], 'alert');
    assert.equal(body.aps.alert.title, 'Hi');

    const jwt = headers.authorization.replace('bearer ', '');
    assert.deepEqual(decodeProtectedHeader(jwt), { alg: 'ES256', kid: 'KEY123' });
    assert.equal(decodeJwt(jwt).iss, 'TEAM456');

    assert.deepEqual(results, [
        { token: 'good', ok: true, status: 200, reason: undefined, dead: false },
        { token: 'bad', ok: false, status: 410, reason: 'Unregistered', dead: true },
    ]);
});

test('uses the sandbox host when asked', async () => {
    resetApnsTokenCache();
    const { calls, connect } = fakeConnect();
    await sendPush(['t'], { title: 'a', body: 'b' }, { config: { ...config, environment: 'sandbox' }, connect });
    assert.equal(calls.host, 'https://api.sandbox.push.apple.com');
});

test('without config it sends nothing and reports NotConfigured', async () => {
    const { calls, connect } = fakeConnect();
    const results = await sendPush(['t'], { title: 'a', body: 'b' }, { config: { ...config, privateKey: undefined }, connect });
    assert.equal(calls.host, null);
    assert.equal(results[0].reason, 'NotConfigured');
});

test('device tokens must be hex and are lower-cased', () => {
    assert.equal(parsePushToken('AB'.repeat(32)), 'ab'.repeat(32));
    assert.equal(parsePushToken('not-a-token'), null);
    assert.equal(parsePushToken(42), null);
});

test('names the missing variables, never their values', () => {
    assert.deepEqual(missingApnsVariables(apnsConfig({ APNS_KEY_ID: 'K', APNS_PRIVATE_KEY: 'secret' })), ['APNS_TEAM_ID']);
    assert.deepEqual(missingApnsVariables(apnsConfig({})), ['APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_PRIVATE_KEY']);
});

test('reads the .p8 key however it was pasted', async () => {
    const pem = config.privateKey;
    const body = pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s/g, '');
    const pastes = [
        pem,
        `  ${pem}  `,
        `"${pem}"`,
        pem.replace(/\n/g, '\\n'),
        pem.replace(/\n/g, ' '),
        pem.replace(/\n/g, '\r\n'),
        body,
        `"${body}"`,
    ];
    for (const paste of pastes) {
        const normalised = normalizePrivateKey(paste);
        assert.ok(normalised.startsWith('-----BEGIN PRIVATE KEY-----\n'), paste);
        await importPKCS8(normalised, 'ES256');
    }
    assert.equal(normalizePrivateKey(''), undefined);
    assert.equal(normalizePrivateKey(undefined), undefined);
});
