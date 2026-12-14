import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/requireUser';
import { errorResponse } from '@/lib/apiErrors';
import { parseAnswers } from '@/lib/onboarding/schema';
import { applyOnboarding } from '@/lib/profileStore';

export const runtime = 'nodejs';

// Called once, right after sign-up, with the answers the new user gave in
// the first-run questions. Safe to repeat: a second call changes nothing.
export async function POST(request) {
    try {
        const user = await requireUser();
        const result = parseAnswers(await request.json().catch(() => null));
        if (!result.ok) {
            return NextResponse.json({ error: 'Those answers couldn’t be read.' }, { status: 400 });
        }
        const applied = await applyOnboarding(user.id, result.answers);
        return NextResponse.json({ applied });
    } catch (error) {
        return errorResponse(error, 'Onboarding API POST', 'Couldn’t save your setup');
    }
}
