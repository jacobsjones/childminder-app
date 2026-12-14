'use client';
import { useState } from 'react';
import { authClient } from '@/lib/authClient';
import { guarded } from '@/components/auth/guarded';

/**
 * Email and password sign-up, used by /sign-up and by the last step of the
 * first-run questions. Pass `name` to use a name already given (the field
 * is then not shown). onSignedUp runs once the account exists and the
 * user is signed in; onError shows a message ('' clears it).
 */
export default function EmailSignUpFields({ name: givenName, onSignedUp, onError, submitLabel = 'Create account' }) {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const askName = givenName === undefined;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setBusy(true);
        onError('');

        await guarded(async () => {
            const { error } = await authClient.signUp.email({ name: askName ? name : givenName, email, password });
            if (error) {
                onError(error.code === 'USER_ALREADY_EXISTS' || error.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
                    ? 'That email already has an account. Sign in instead.'
                    : error.message || 'Couldn’t create your account. Please try again.');
                setBusy(false);
                return;
            }
            await onSignedUp();
        }, (message) => { onError(message); setBusy(false); });
    };

    return (
        <form onSubmit={handleSubmit}>
            {askName && (
                <>
                    <label htmlFor="name">Your name</label>
                    <input id="name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
                </>
            )}

            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required />

            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="new-password" aria-describedby="password-hint" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
            <p id="password-hint" style={{ color: 'var(--ink-soft)', fontSize: '0.85rem', margin: '-0.6rem 0 1rem' }}>At least 8 characters.</p>

            <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={busy}>
                {busy ? 'Creating account…' : submitLabel}
            </button>
        </form>
    );
}
