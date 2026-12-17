import { appleClientId, generateAppleClientSecret, isAppleConfigured } from '@/lib/appleAuth';
import { APPLE_CODE_HEADER } from '@/lib/appleRevokeHeader';

export { APPLE_CODE_HEADER };

// App Store guideline 5.1.1(v): deleting an account that uses Sign in with
// Apple must also revoke the app's Apple tokens, which disconnects the app
// from the person's Apple ID (Apple technote TN3194).
//
// Two sources of a token to revoke:
// - the website's redirect flow stores Apple's refresh token on the account
//   row (issued to the Services ID, APPLE_CLIENT_ID);
// - the iOS app's native sheet gives only an identity token at sign-in, so
//   the app asks Apple for a fresh authorization code when deleting and sends
//   it in the APPLE_CODE_HEADER. It is exchanged for tokens (issued to the
//   bundle id) and those are revoked.

const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';

async function postForm(fetchImpl, url, fields) {
    const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
    });
    if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`${url} answered ${response.status} ${detail}`.trim());
    }
    return response;
}

async function revokeToken({ fetchImpl, clientId, clientSecret, token, hint }) {
    await postForm(fetchImpl, APPLE_REVOKE_URL, {
        client_id: clientId,
        client_secret: clientSecret,
        token,
        token_type_hint: hint,
    });
}

/**
 * Revokes the Apple tokens of a user who is about to be deleted. Never
 * throws: a failure is logged and the deletion goes ahead, because keeping
 * the account would be worse for the person than a token Apple still holds.
 * Returns how many tokens were revoked.
 *
 * query(sql, params) runs SQL and returns { rows }; fetchImpl and
 * clientSecretFor are injectable for tests.
 */
export async function revokeAppleAccess({
    userId,
    authorizationCode,
    query,
    fetchImpl = fetch,
    clientSecretFor = generateAppleClientSecret,
    configured = isAppleConfigured(),
}) {
    if (!configured || !userId) return 0;

    let revoked = 0;
    const attempt = async (label, fn) => {
        try {
            await fn();
            revoked += 1;
        } catch (error) {
            console.error(`[apple-revoke] ${label} failed for user ${userId}:`, error?.message || error);
        }
    };

    let rows;
    try {
        ({ rows } = await query(
            `SELECT "refreshToken", "accessToken" FROM account WHERE "userId" = $1 AND "providerId" = 'apple'`,
            [userId],
        ));
    } catch (error) {
        console.error(`[apple-revoke] could not read Apple accounts for user ${userId}:`, error?.message || error);
        return 0;
    }
    // Not an Apple user: nothing to revoke, and a code sent anyway is ignored.
    if (!rows?.length) return 0;

    // Tokens stored by the website's redirect flow.
    const webClientId = appleClientId();
    for (const row of rows) {
        const token = row.refreshToken || row.accessToken;
        if (!token) continue;
        await attempt('revoking stored token', async () => revokeToken({
            fetchImpl,
            clientId: webClientId,
            clientSecret: await clientSecretFor(webClientId),
            token,
            hint: row.refreshToken ? 'refresh_token' : 'access_token',
        }));
    }

    // A fresh code from the iOS app's native sheet.
    if (authorizationCode) {
        const appClientId = process.env.APPLE_APP_BUNDLE_IDENTIFIER;
        await attempt('revoking native sign-in', async () => {
            const clientSecret = await clientSecretFor(appClientId);
            const response = await postForm(fetchImpl, APPLE_TOKEN_URL, {
                client_id: appClientId,
                client_secret: clientSecret,
                code: authorizationCode,
                grant_type: 'authorization_code',
            });
            const tokens = await response.json();
            const token = tokens.refresh_token || tokens.access_token;
            if (!token) throw new Error('Apple returned no token for the authorization code');
            await revokeToken({
                fetchImpl,
                clientId: appClientId,
                clientSecret,
                token,
                hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
            });
        });
    }

    return revoked;
}
