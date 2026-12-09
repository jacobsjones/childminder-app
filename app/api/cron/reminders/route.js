import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isApnsConfigured, sendPush } from '@/lib/apns';
import { pushQuery, removeDeadTokens } from '@/lib/pushStore';
import { runReminders } from '@/lib/reminders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Vercel Cron calls this once a day (vercel.json) and sends
// "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set.
function authorised(request) {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    const given = Buffer.from(request.headers.get('authorization') || '');
    const expected = Buffer.from(`Bearer ${secret}`);
    return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Sends today's invoice and payment reminders. Add ?force=1 to send both now. */
export async function GET(request) {
    if (!authorised(request)) {
        return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
    }
    if (!isApnsConfigured()) {
        return NextResponse.json({ skipped: 'APNs is not configured' });
    }
    try {
        const force = new URL(request.url).searchParams.get('force') === '1';
        const summary = await runReminders({ query: pushQuery, send: sendPush, removeDead: removeDeadTokens, force });
        console.log('[Reminders]', JSON.stringify(summary));
        return NextResponse.json(summary);
    } catch (error) {
        console.error('[Reminders] Run failed:', error);
        return NextResponse.json({ error: 'Reminder run failed' }, { status: 500 });
    }
}
