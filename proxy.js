import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { isAuthPage, onboardingEnabled, RETURNING_COOKIE, signedOutDestination } from '@/lib/authPaths';

// Signed-out visitors to any app page go to the first-run questions
// (/welcome) the first time, and to /sign-in once this browser has had an
// account, or always while ONBOARDING_ENABLED is off. API routes are not
// matched here: each one checks the session itself and answers 401.
export async function proxy(request) {
    const { pathname } = request.nextUrl;

    if (pathname === '/welcome' && !onboardingEnabled()) {
        return NextResponse.redirect(new URL('/sign-in', request.url));
    }
    if (isAuthPage(pathname)) {
        return NextResponse.next();
    }

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
        const destination = signedOutDestination({
            enabled: onboardingEnabled(),
            returning: request.cookies.has(RETURNING_COOKIE),
        });
        return NextResponse.redirect(new URL(destination, request.url));
    }

    return NextResponse.next();
}

export const config = {
    // Everything except API routes, Next.js internals and files with an extension
    matcher: ['/((?!api/|_next/|.*\\..*).*)'],
};
