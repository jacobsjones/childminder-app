import http2 from 'node:http2';
import { importPKCS8, SignJWT } from 'jose';

// Sends push notifications to the iOS app through Apple Push Notification
// service (APNs), with token-based (.p8 key) authentication. See PUSH_SETUP.md.

const HOSTS = {
    production: 'https://api.push.apple.com',
    sandbox: 'https://api.sandbox.push.apple.com',
};

// Apple rejects a provider token older than an hour and throttles one that
// is refreshed more than every 20 minutes, so reuse one for 50 minutes.
const TOKEN_LIFETIME_MS = 50 * 60 * 1000;

// APNs answers 410, or 400 with one of these, for a token that will never
// work again: the app was deleted, or the token belongs to another app.
const DEAD_TOKEN_REASONS = new Set(['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic']);

/**
 * Turns the .p8 key however it was pasted into Vercel (one line, literal
 * "\n", quotes, leading spaces, or only the middle part without the
 * BEGIN/END lines) back into the PEM text jose expects.
 */
export function normalizePrivateKey(value) {
    if (!value) return undefined;
    const body = String(value)
        .replace(/\\n/g, '\n')
        .replace(/-----(BEGIN|END)[A-Z ]*-----/g, '')
        .replace(/[^A-Za-z0-9+/=]/g, '');
    if (!body) return undefined;
    const lines = body.match(/.{1,64}/g).join('\n');
    return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----\n`;
}

export function apnsConfig(env = process.env) {
    return {
        keyId: env.APNS_KEY_ID,
        teamId: env.APNS_TEAM_ID || env.APPLE_TEAM_ID,
        privateKey: normalizePrivateKey(env.APNS_PRIVATE_KEY),
        bundleId: env.APNS_BUNDLE_ID || env.APPLE_APP_BUNDLE_IDENTIFIER || 'com.jacobjones.littlehours',
        // TestFlight and App Store builds use production. Only a build run
        // from Xcode on a cable uses sandbox.
        environment: env.APNS_ENVIRONMENT === 'sandbox' ? 'sandbox' : 'production',
    };
}

/** Names of the environment variables still missing (names only, never values). */
export function missingApnsVariables(config = apnsConfig()) {
    const missing = [];
    if (!config.keyId) missing.push('APNS_KEY_ID');
    if (!config.teamId) missing.push('APNS_TEAM_ID');
    if (!config.privateKey) missing.push('APNS_PRIVATE_KEY');
    if (!config.bundleId) missing.push('APNS_BUNDLE_ID');
    return missing;
}

/** Push stays off until the APNs key is configured. */
export function isApnsConfigured(config = apnsConfig()) {
    return missingApnsVariables(config).length === 0;
}

let cachedToken = null; // { value, keyId, createdAt }

async function providerToken(config, now = Date.now()) {
    if (cachedToken && cachedToken.keyId === config.keyId && now - cachedToken.createdAt < TOKEN_LIFETIME_MS) {
        return cachedToken.value;
    }
    const key = await importPKCS8(config.privateKey, 'ES256');
    const value = await new SignJWT({})
        .setProtectedHeader({ alg: 'ES256', kid: config.keyId })
        .setIssuer(config.teamId)
        .setIssuedAt(Math.floor(now / 1000))
        .sign(key);
    cachedToken = { value, keyId: config.keyId, createdAt: now };
    return value;
}

/** The JSON body APNs expects. `url` is opened in the app when the notification is tapped. */
export function buildPayload({ title, body, url, threadId }) {
    const payload = {
        aps: {
            alert: { title, body },
            sound: 'default',
        },
    };
    if (threadId) payload.aps['thread-id'] = threadId;
    if (url) payload.url = url;
    return payload;
}

/** True when APNs says the token can be thrown away. */
export function isDeadToken(status, reason) {
    return status === 410 || (status === 400 && DEAD_TOKEN_REASONS.has(reason));
}

function postOne(session, { path, headers, body }) {
    return new Promise((resolve) => {
        const request = session.request({ ':method': 'POST', ':path': path, ...headers });
        let status = 0;
        let data = '';
        request.setEncoding('utf8');
        request.setTimeout(10_000, () => request.close(http2.constants.NGHTTP2_CANCEL));
        request.on('response', (responseHeaders) => { status = responseHeaders[':status']; });
        request.on('data', (chunk) => { data += chunk; });
        request.on('end', () => {
            let reason;
            try { reason = data ? JSON.parse(data).reason : undefined; } catch { reason = undefined; }
            resolve({ status, reason });
        });
        request.on('error', (error) => resolve({ status: 0, reason: error.message }));
        request.end(body);
    });
}

/**
 * Sends one notification to each device token. Never throws.
 * Returns [{ token, ok, status, reason, dead }], one per token.
 *
 * `connect` is injectable for tests; it returns an object with
 * request(headers) (like an http2 session) and close().
 */
export async function sendPush(tokens, notification, { config = apnsConfig(), connect = http2.connect } = {}) {
    if (!tokens.length) return [];
    if (!isApnsConfigured(config)) {
        return tokens.map((token) => ({ token, ok: false, status: 0, reason: 'NotConfigured', dead: false }));
    }

    let session;
    try {
        const jwt = await providerToken(config);
        session = connect(HOSTS[config.environment]);
        session.on?.('error', (error) => console.error('[APNs] Connection error:', error.message));

        const body = JSON.stringify(buildPayload(notification));
        const headers = {
            authorization: `bearer ${jwt}`,
            'apns-topic': config.bundleId,
            'apns-push-type': 'alert',
            'apns-priority': '10',
            'content-type': 'application/json',
        };

        return await Promise.all(tokens.map(async (token) => {
            const { status, reason } = await postOne(session, { path: `/3/device/${token}`, headers, body });
            return { token, ok: status === 200, status, reason, dead: isDeadToken(status, reason) };
        }));
    } catch (error) {
        console.error('[APNs] Send failed:', error);
        return tokens.map((token) => ({ token, ok: false, status: 0, reason: error.message, dead: false }));
    } finally {
        session?.close();
    }
}

/** For tests: forget the cached provider token. */
export function resetApnsTokenCache() {
    cachedToken = null;
}
