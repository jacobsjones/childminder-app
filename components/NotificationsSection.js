'use client';
import { useEffect, useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { FormError } from '@/components/auth/AuthShell';
import { enablePush, pushAvailable, pushPermission, sendTestPush, updatePushPrefs } from '@/lib/nativePush';
import { successHaptic, tapHaptic } from '@/lib/haptics';

const REMINDERS = [
    {
        key: 'invoiceReminders',
        label: 'Invoice reminders',
        hint: 'On the 1st of the month, if anyone had hours last month and has no invoice yet.',
    },
    {
        key: 'paymentReminders',
        label: 'Payment reminders',
        hint: 'On Mondays, if an invoice is still unpaid two weeks after it was sent.',
    },
];

const hint = { color: 'var(--ink-soft)', fontSize: '0.95rem', marginBottom: '1rem' };

/** Settings > Notifications. Only shown in the iOS app. */
export default function NotificationsSection() {
    const [shown, setShown] = useState(false);
    // null while checking, then 'prompt' | 'denied' | 'granted'
    const [permission, setPermission] = useState(null);
    const [device, setDevice] = useState(null); // { token, prefs }
    const [busy, setBusy] = useState(null); // 'enable' | 'test' | a REMINDERS key
    const [error, setError] = useState('');
    const [testSent, setTestSent] = useState(false);

    useEffect(() => {
        if (!pushAvailable()) return undefined;
        let cancelled = false;
        (async () => {
            setShown(true);
            try {
                const state = await pushPermission();
                if (state !== 'granted') {
                    if (!cancelled) setPermission(state);
                    return;
                }
                // Already allowed: registering again shows no prompt and fetches the preferences.
                const result = await enablePush();
                if (!cancelled) {
                    setPermission(result.permission);
                    if (result.prefs) setDevice({ token: result.token, prefs: result.prefs });
                }
            } catch (err) {
                if (!cancelled) {
                    setPermission('granted');
                    setError(err.message);
                }
            }
        })();
        return () => { cancelled = true; };
    }, []);

    if (!shown) return null;

    const turnOn = async () => {
        setError('');
        setBusy('enable');
        try {
            const result = await enablePush();
            setPermission(result.permission);
            if (result.prefs) {
                setDevice({ token: result.token, prefs: result.prefs });
                successHaptic();
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(null);
        }
    };

    const toggle = async (key, value) => {
        setError('');
        setBusy(key);
        tapHaptic();
        const previous = device.prefs;
        setDevice({ ...device, prefs: { ...previous, [key]: value } });
        try {
            const prefs = await updatePushPrefs(device.token, { [key]: value });
            setDevice((current) => ({ ...current, prefs }));
        } catch (err) {
            setDevice((current) => ({ ...current, prefs: previous }));
            setError(err.message);
        } finally {
            setBusy(null);
        }
    };

    const test = async () => {
        setError('');
        setTestSent(false);
        setBusy('test');
        try {
            await sendTestPush(device.token);
            setTestSent(true);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(null);
        }
    };

    return (
        <section className="card" style={{ marginBottom: '1.5rem' }} aria-busy={permission === null}>
            <div className="row" style={{ marginBottom: '0.5rem' }}>
                <Bell size={22} color="var(--leaf)" aria-hidden="true" />
                <h3 style={{ margin: 0 }}>Notifications</h3>
            </div>

            {(permission === null || (permission === 'granted' && !device && !error)) && <p style={hint}>Checking…</p>}

            {permission === 'prompt' && (<>
                <p style={hint}>
                    Get a nudge on this iPhone when it’s time to send invoices, and when a payment is overdue.
                </p>
                <button type="button" className="btn btn-primary" onClick={turnOn} disabled={busy === 'enable'}>
                    <BellRing size={18} /> {busy === 'enable' ? 'Turning on…' : 'Turn on reminders'}
                </button>
            </>)}

            {permission === 'denied' && (
                <p style={{ ...hint, marginBottom: 0 }}>
                    Notifications are turned off for LittleHours. To get reminders, open the iPhone Settings app,
                    tap <strong style={{ color: 'var(--ink)' }}>Notifications</strong>, then <strong style={{ color: 'var(--ink)' }}>LittleHours</strong>, and turn on Allow Notifications.
                </p>
            )}

            {permission === 'granted' && device && (<>
                <p style={hint}>Reminders arrive in the morning, UK time.</p>
                <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 1rem' }}>
                    {REMINDERS.map(({ key, label, hint: detail }, index) => (
                        <li
                            key={key}
                            className="row-between"
                            style={{ gap: '1rem', padding: '0.85rem 0', borderTop: index ? '1px solid var(--line)' : 'none' }}
                        >
                            <div>
                                <div id={`${key}-label`} style={{ fontWeight: 600 }}>{label}</div>
                                <div id={`${key}-hint`} style={{ color: 'var(--ink-soft)', fontSize: '0.88rem', marginTop: '0.15rem' }}>{detail}</div>
                            </div>
                            <label className="switch" style={{ flexShrink: 0 }}>
                                <input
                                    type="checkbox"
                                    role="switch"
                                    aria-labelledby={`${key}-label`}
                                    aria-describedby={`${key}-hint`}
                                    checked={Boolean(device.prefs[key])}
                                    disabled={busy === key}
                                    onChange={(e) => toggle(key, e.target.checked)}
                                />
                                <span className="slider" aria-hidden="true" />
                            </label>
                        </li>
                    ))}
                </ul>
                <button type="button" className="btn btn-outline" onClick={test} disabled={busy === 'test'}>
                    <BellRing size={18} /> {busy === 'test' ? 'Sending…' : 'Send a test notification'}
                </button>
                {testSent && (
                    <p role="status" style={{ color: 'var(--leaf-deep)', fontSize: '0.9rem', marginTop: '0.75rem', fontWeight: 600 }}>
                        Sent. It should arrive in a few seconds.
                    </p>
                )}
            </>)}

            <FormError message={error} />
        </section>
    );
}
