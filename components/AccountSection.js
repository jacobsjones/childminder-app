'use client';
import { useEffect, useRef, useState } from 'react';
import { UserRound, LogOut, KeyRound, Trash2 } from 'lucide-react';
import { authClient } from '@/lib/authClient';
import { FormError } from '@/components/auth/AuthShell';
import { guarded } from '@/components/auth/guarded';
import { APPLE_CODE_HEADER } from '@/lib/appleRevokeHeader';
import { hasNativeAppleSignIn, NativeAppleSignIn } from '@/lib/nativeAppleSignIn';
import { forgetPushDevice } from '@/lib/nativePush';

export default function AccountSection() {
    const { data: session } = authClient.useSession();
    // Apple-only accounts have no password to change or confirm with; null until known
    const [hasPassword, setHasPassword] = useState(null);
    // Whether Sign in with Apple is linked, so deleting can revoke it
    const [hasApple, setHasApple] = useState(false);
    const [panel, setPanel] = useState(null);
    const [signOutError, setSignOutError] = useState('');
    const [signingOut, setSigningOut] = useState(false);

    useEffect(() => {
        let cancelled = false;
        // If accounts cannot be loaded, assume a password so the full account options stay available
        authClient.listAccounts().then(({ data, error }) => {
            if (error) console.error('Could not load accounts:', error);
            if (cancelled) return;
            const providers = Array.isArray(data) ? data.map((a) => a.providerId ?? a.provider) : null;
            setHasPassword(providers ? providers.includes('credential') : true);
            setHasApple(providers ? providers.includes('apple') : false);
        }).catch((error) => {
            console.error('Could not load accounts:', error);
            if (!cancelled) setHasPassword(true);
        });
        return () => { cancelled = true; };
    }, []);

    const signOut = async () => {
        setSignOutError('');
        setSigningOut(true);
        await guarded(async () => {
            await forgetPushDevice();
            const { error } = await authClient.signOut();
            if (error) {
                setSignOutError(error.message || 'Couldn’t sign you out. Please try again.');
                setSigningOut(false);
                return;
            }
            window.location.href = '/sign-in';
        }, (message) => { setSignOutError(message); setSigningOut(false); });
    };

    return (
        <section className="card" style={{ marginBottom: '1.5rem' }}>
            <div className="row" style={{ marginBottom: '0.5rem' }}>
                <UserRound size={22} color="var(--leaf)" aria-hidden="true" />
                <h3 style={{ margin: 0 }}>Account</h3>
            </div>
            <p style={{ color: 'var(--ink-soft)', marginBottom: '1rem', fontSize: '0.95rem' }}>
                Signed in as <strong style={{ color: 'var(--ink)' }}>{session?.user?.email || '…'}</strong>
            </p>

            <div className="row" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
                {hasPassword === true && (
                    <button type="button" className="btn btn-outline" aria-expanded={panel === 'password'} onClick={() => setPanel(panel === 'password' ? null : 'password')}>
                        <KeyRound size={18} /> Change password
                    </button>
                )}
                <button type="button" className="btn btn-outline" onClick={signOut} disabled={signingOut}>
                    <LogOut size={18} /> Sign out
                </button>
                <button type="button" className="btn btn-danger-soft" aria-expanded={panel === 'delete'} disabled={hasPassword === null} onClick={() => setPanel(panel === 'delete' ? null : 'delete')}>
                    <Trash2 size={18} /> Delete account
                </button>
            </div>

            <FormError message={signOutError} />
            {panel === 'password' && hasPassword === true && <ChangePasswordForm onDone={() => setPanel(null)} />}
            {panel === 'delete' && hasPassword !== null && <DeleteAccountForm hasPassword={hasPassword} hasApple={hasApple} userId={session?.user?.id} onCancel={() => setPanel(null)} />}
        </section>
    );
}

function ChangePasswordForm({ onDone }) {
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    const doneTimer = useRef(null);

    useEffect(() => () => clearTimeout(doneTimer.current), []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        await guarded(async () => {
            const { error: changeError } = await authClient.changePassword({
                currentPassword,
                newPassword,
                revokeOtherSessions: true,
            });
            setBusy(false);
            if (changeError) {
                setError(changeError.code === 'INVALID_PASSWORD'
                    ? 'Your current password isn’t right.'
                    : changeError.message || 'Couldn’t change your password.');
                return;
            }
            setDone(true);
            doneTimer.current = setTimeout(onDone, 1500);
        }, (message) => { setError(message); setBusy(false); });
    };

    return (
        <form onSubmit={handleSubmit} style={{ marginTop: '1.25rem' }}>
            <FormError message={error} />
            <label htmlFor="current-password">Current password</label>
            <input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
            <label htmlFor="new-password">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
            <button type="submit" className="btn btn-primary" disabled={busy || done}>
                {done ? 'Password changed' : busy ? 'Saving…' : 'Save new password'}
            </button>
        </form>
    );
}

// In the iOS app, an account linked to Sign in with Apple confirms with
// Apple before deleting: the fresh authorization code lets the server revoke
// the app's Apple sign-in (App Store guideline 5.1.1(v)). For an Apple-only
// account the fresh sign-in also renews the session, which Better Auth needs
// before deleting without a password. Returns { code } or { error }.
async function confirmWithApple({ hasPassword, userId }) {
    let result;
    try {
        result = await NativeAppleSignIn.authorize();
    } catch (error) {
        if (error?.code === 'CANCELED') return { error: 'To delete your account, confirm with Apple.' };
        console.error('Apple confirmation failed:', error);
        return { error: 'Couldn’t confirm with Apple. Please try again.' };
    }
    if (!hasPassword && result.identityToken) {
        const { error } = await authClient.signIn.social({ provider: 'apple', idToken: { token: result.identityToken } });
        if (error) return { error: error.message || 'Couldn’t confirm with Apple. Please try again.' };
        const { data } = await authClient.getSession();
        if (data?.user?.id !== userId) {
            // A different Apple ID: that account is signed in now, not this one.
            window.location.href = '/settings';
            return { error: 'That Apple ID belongs to a different account. Nothing was deleted.' };
        }
    }
    return { code: result.authorizationCode || '' };
}

function DeleteAccountForm({ hasPassword, hasApple, userId, onCancel }) {
    const [confirmText, setConfirmText] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        await guarded(async () => {
            const headers = {};
            if (hasApple && hasNativeAppleSignIn()) {
                const { code, error } = await confirmWithApple({ hasPassword, userId });
                if (error) {
                    setBusy(false);
                    setError(error);
                    return;
                }
                if (code) headers[APPLE_CODE_HEADER] = code;
            }
            const { error: deleteError } = await authClient.deleteUser(hasPassword ? { password } : {}, { headers });
            if (deleteError) {
                setBusy(false);
                if (deleteError.code === 'INVALID_PASSWORD') {
                    setError('That password isn’t right.');
                } else if (!hasPassword && deleteError.code === 'SESSION_EXPIRED') {
                    // Apple-only accounts need a recent sign-in instead of a password
                    setError('For your security, please sign out, sign back in with Apple, then try again.');
                } else {
                    setError(deleteError.message || 'Couldn’t delete your account.');
                }
                return;
            }
            window.location.href = '/sign-up';
        }, (message) => { setError(message); setBusy(false); });
    };

    return (
        <form onSubmit={handleSubmit} style={{ marginTop: '1.25rem' }}>
            <p style={{ marginBottom: '1rem' }}>
                This permanently deletes your account and every child, hour, invoice and setting in it. It can&apos;t be undone.
            </p>
            <FormError message={error} />
            {hasPassword && (
                <>
                    <label htmlFor="delete-password">Your password</label>
                    <input id="delete-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </>
            )}
            <label htmlFor="delete-confirm">Type DELETE to confirm</label>
            <input id="delete-confirm" type="text" autoComplete="off" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} required />
            <div className="row" style={{ gap: '0.6rem' }}>
                <button type="submit" className="btn btn-danger-soft" disabled={busy || confirmText !== 'DELETE'}>
                    {busy ? 'Deleting…' : 'Delete my account'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
            </div>
        </form>
    );
}
