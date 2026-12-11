import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/requireUser';
import { errorResponse } from '@/lib/apiErrors';
import { parsePushToken } from '@/lib/pushToken';
import { isApnsConfigured, missingApnsVariables, sendPush } from '@/lib/apns';
import { deviceTokensForUser, removeDeadTokens } from '@/lib/pushStore';

export const runtime = 'nodejs';

/** Sends a test notification to the phone that asked, so the person can see it works. */
export async function POST(request) {
    try {
        const user = await requireUser();
        if (!isApnsConfigured()) {
            const missing = missingApnsVariables().join(', ');
            console.error('[Push test] Missing environment variables:', missing);
            return NextResponse.json({ error: `Notifications aren’t set up on the server yet. Missing in Vercel: ${missing}.` }, { status: 503 });
        }
        const body = await request.json().catch(() => ({}));
        const token = parsePushToken(body.token);
        const tokens = (await deviceTokensForUser(user.id)).filter((t) => !token || t === token);
        if (!tokens.length) {
            return NextResponse.json({ error: 'This iPhone isn’t registered for notifications yet.' }, { status: 404 });
        }

        const results = await sendPush(tokens, {
            title: 'LittleHours',
            body: 'Notifications are working. You’ll get invoice and payment reminders here.',
            url: '/settings',
        });
        await removeDeadTokens(results.filter((r) => r.dead).map((r) => r.token));
        const failed = results.find((r) => !r.ok);
        if (failed) {
            console.error('[Push test] APNs refused:', failed.status, failed.reason);
            const message = failed.status
                ? `Apple refused the notification (${failed.reason || failed.status}).`
                : /pkcs8|PKCS#8|key/i.test(failed.reason || '')
                    ? 'The APNs key in Vercel (APNS_PRIVATE_KEY) couldn’t be read. Paste the whole .p8 file again.'
                    : `Couldn’t reach Apple (${failed.reason || 'unknown error'}).`;
            return NextResponse.json({ error: message }, { status: 502 });
        }
        return NextResponse.json({ success: true });
    } catch (error) {
        return errorResponse(error, 'Push test', 'Could not send a test notification');
    }
}
