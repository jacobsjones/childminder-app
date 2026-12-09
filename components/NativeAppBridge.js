'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { listenForNotificationTaps, refreshPushRegistration } from '@/lib/nativePush';

/**
 * iOS app only: opens the right page when a notification is tapped, and
 * keeps this phone's push token up to date on the server. Renders nothing.
 */
export default function NativeAppBridge() {
    const router = useRouter();

    useEffect(() => {
        let stop = () => {};
        let cancelled = false;
        listenForNotificationTaps((url) => router.push(url))
            .then((remove) => { if (cancelled) remove(); else stop = remove; })
            .catch((error) => console.error('[Push] Tap listener failed:', error));
        refreshPushRegistration().catch((error) => console.error('[Push] Refresh failed:', error));
        return () => { cancelled = true; stop(); };
    }, [router]);

    return null;
}
