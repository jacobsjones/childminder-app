'use client';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

// Push notifications in the iOS app (@capacitor/push-notifications). The
// phone's APNs token goes to /api/push/devices; the server sends invoice and
// payment reminders to it (lib/reminders.js).

const TOKEN_KEY = 'littlehours.pushToken';
const REGISTER_TIMEOUT_MS = 15_000;

let listenersReady = null;
let waiters = [];

/** True in an iOS build that includes the push plugin. */
export function pushAvailable() {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('PushNotifications');
}

export function storedPushToken() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

function settle(result) {
    const pending = waiters;
    waiters = [];
    pending.forEach((waiter) => waiter(result));
}

async function postToken(token) {
    const response = await fetch('/api/push/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
    });
    if (response.status === 401) return null; // signed out: registered again after sign-in
    if (!response.ok) throw new Error('Could not save this iPhone for notifications.');
    return response.json();
}

function ensureListeners() {
    listenersReady ??= Promise.all([
        PushNotifications.addListener('registration', async ({ value }) => {
            try { localStorage.setItem(TOKEN_KEY, value); } catch { /* private mode */ }
            try {
                settle({ token: value, prefs: await postToken(value) });
            } catch (error) {
                settle({ error });
            }
        }),
        PushNotifications.addListener('registrationError', ({ error }) => {
            console.error('[Push] Registration failed:', error);
            settle({ error: new Error('iOS could not set up notifications. Please try again later.') });
        }),
    ]);
    return listenersReady;
}

async function registerAndWait() {
    await ensureListeners();
    const result = new Promise((resolve) => {
        waiters.push(resolve);
        setTimeout(() => resolve({ error: new Error('iOS took too long to set up notifications. Please try again.') }), REGISTER_TIMEOUT_MS);
    });
    await PushNotifications.register();
    const { token, prefs, error } = await result;
    if (error) throw error;
    return { token, prefs };
}

/** 'granted', 'denied' or 'prompt'; null outside the iOS app. */
export async function pushPermission() {
    if (!pushAvailable()) return null;
    const { receive } = await PushNotifications.checkPermissions();
    return receive === 'granted' || receive === 'denied' ? receive : 'prompt';
}

/**
 * Asks iOS for permission (only the first time shows a prompt), registers
 * the phone with the server and returns { permission, token, prefs }.
 */
export async function enablePush() {
    const { receive } = await PushNotifications.requestPermissions();
    if (receive !== 'granted') return { permission: receive === 'denied' ? 'denied' : 'prompt' };
    const { token, prefs } = await registerAndWait();
    return { permission: 'granted', token, prefs };
}

/** On app start: keeps the server's copy of the token fresh when notifications are already on. */
export async function refreshPushRegistration() {
    if (!pushAvailable()) return;
    await ensureListeners();
    if ((await pushPermission()) === 'granted') await PushNotifications.register();
}

/** Opens the page a tapped notification points to (its `url`, a path in this app). */
export async function listenForNotificationTaps(navigate) {
    if (!pushAvailable()) return () => {};
    const handle = await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        const url = notification?.data?.url;
        if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) navigate(url);
    });
    return () => handle.remove();
}

export async function updatePushPrefs(token, prefs) {
    const response = await fetch('/api/push/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, ...prefs }),
    });
    if (!response.ok) throw new Error('Couldn’t save that change. Please try again.');
    return response.json();
}

export async function sendTestPush(token) {
    const response = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
    });
    if (!response.ok) {
        const { error } = await response.json().catch(() => ({}));
        throw new Error(error || 'Couldn’t send a test notification.');
    }
}

/** Before sign-out: stop this account's reminders going to this phone. Never throws. */
export async function forgetPushDevice() {
    const token = pushAvailable() ? storedPushToken() : null;
    if (!token) return;
    try {
        await fetch('/api/push/devices', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
        });
    } catch (error) {
        console.error('[Push] Could not forget this device:', error);
    }
}
