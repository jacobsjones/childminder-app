'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { isAuthPage } from '@/lib/authPaths';
import { finishOnboarding } from '@/lib/onboarding/finish';

/**
 * On signed-in pages: saves any finished first-run answers still on this
 * phone. The account step saves them itself; this catches the web Sign in
 * with Apple path, which leaves the page and comes back to '/', and retries
 * after a failed save. Renders nothing.
 */
export default function OnboardingFinisher() {
    const pathname = usePathname();
    const signedInPage = !isAuthPage(pathname);

    useEffect(() => {
        if (!signedInPage) return;
        finishOnboarding()
            .then((applied) => {
                // Home loaded before the first child existed: show it.
                if (applied === 'full' && window.location.pathname === '/') window.location.reload();
            })
            .catch((error) => console.error('[Onboarding] Saving the setup failed:', error));
    }, [signedInPage]);

    return null;
}
