'use client';
import { useState } from 'react';
import Link from 'next/link';
import { FormError } from '@/components/auth/AuthShell';
import AppleSignInButton from '@/components/auth/AppleSignInButton';
import EmailSignUpFields from '@/components/auth/EmailSignUpFields';
import { finishOnboarding } from '@/lib/onboarding/finish';
import styles from '@/components/onboarding/Onboarding.module.css';

// The last first-run step. Once the account exists the answers are saved
// straight away, then the app opens. If saving fails the answers stay on
// the phone and OnboardingFinisher tries again on the next page.
async function saveAndOpen() {
    try {
        await finishOnboarding();
    } catch (error) {
        console.error('[Onboarding] Saving the setup failed, will retry:', error);
    }
    window.location.href = '/';
}

export default function AccountStep({ answers, appleEnabled, appleWebEnabled, headingRef }) {
    const [error, setError] = useState('');
    const alreadyExists = error.startsWith('That email already has an account');

    return (
        <div className={styles.account}>
            <h1 ref={headingRef} tabIndex={-1} className={styles.question}>Save your setup</h1>
            <p className={styles.hint}>Make an account to keep your details safe and send invoices to parents.</p>

            <FormError message={error} />
            {alreadyExists && (
                <p style={{ margin: '-0.5rem 0 1rem' }}><Link href="/sign-in" style={{ color: 'var(--leaf-deep)', fontWeight: 600 }}>Sign in instead</Link></p>
            )}

            {appleEnabled && <AppleSignInButton onError={setError} onSignedIn={saveAndOpen} label="Continue with Apple" webEnabled={appleWebEnabled} />}

            <EmailSignUpFields name={answers.name} onError={setError} onSignedUp={saveAndOpen} />

            <p className={styles.legal}>
                <Link href="/privacy">Privacy policy</Link>
                {' · '}
                <Link href="/support">Help &amp; support</Link>
            </p>
        </div>
    );
}
