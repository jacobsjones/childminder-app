import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/requireUser';
import { errorResponse } from '@/lib/apiErrors';
import { parsePushToken } from '@/lib/pushToken';
import { registerDevice, removeDevice, updateDevicePrefs } from '@/lib/pushStore';

export const runtime = 'nodejs';

const badToken = () => NextResponse.json({ error: 'Invalid device token' }, { status: 400 });

/** The iOS app registers its push token here after the person allows notifications. */
export async function POST(request) {
    try {
        const user = await requireUser();
        const body = await request.json().catch(() => ({}));
        const token = parsePushToken(body.token);
        if (!token) return badToken();
        return NextResponse.json(await registerDevice(user.id, token));
    } catch (error) {
        return errorResponse(error, 'Push devices POST', 'Could not save this device');
    }
}

/** Turns invoice or payment reminders on or off for one device. */
export async function PATCH(request) {
    try {
        const user = await requireUser();
        const body = await request.json().catch(() => ({}));
        const token = parsePushToken(body.token);
        if (!token) return badToken();
        const prefs = {};
        for (const key of ['invoiceReminders', 'paymentReminders']) {
            if (typeof body[key] === 'boolean') prefs[key] = body[key];
        }
        const device = await updateDevicePrefs(user.id, token, prefs);
        if (!device) return NextResponse.json({ error: 'Device not found' }, { status: 404 });
        return NextResponse.json(device);
    } catch (error) {
        return errorResponse(error, 'Push devices PATCH', 'Could not update reminders');
    }
}

/** Forgets a device, e.g. on sign-out, so the next person on the phone gets no reminders meant for this account. */
export async function DELETE(request) {
    try {
        const user = await requireUser();
        const body = await request.json().catch(() => ({}));
        const token = parsePushToken(body.token);
        if (!token) return badToken();
        await removeDevice(user.id, token);
        return NextResponse.json({ success: true });
    } catch (error) {
        return errorResponse(error, 'Push devices DELETE', 'Could not remove this device');
    }
}
