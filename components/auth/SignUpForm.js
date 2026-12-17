'use client';
import { useState } from 'react';
import Link from 'next/link';
import AuthShell, { FormError } from '@/components/auth/AuthShell';
import AppleSignInButton from '@/components/auth/AppleSignInButton';
import EmailSignUpFields from '@/components/auth/EmailSignUpFields';

export default function SignUpForm({ appleEnabled, appleWebEnabled }) {
    const [error, setError] = useState('');

    return (
        <AuthShell title="Create your account" subtitle="Track hours and send invoices for the children you care for.">
            <FormError message={error} />

            {appleEnabled && <AppleSignInButton onError={setError} webEnabled={appleWebEnabled} />}

            <EmailSignUpFields onError={setError} onSignedUp={() => { window.location.href = '/'; }} />

            <p style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.95rem' }}>
                Already have an account? <Link href="/sign-in">Sign in</Link>
            </p>
        </AuthShell>
    );
}
