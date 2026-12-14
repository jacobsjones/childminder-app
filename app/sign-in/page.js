import SignInForm from '@/components/auth/SignInForm';
import { isAppleConfigured } from '@/lib/appleAuth';
import { onboardingEnabled } from '@/lib/authPaths';

export const metadata = { title: 'Sign in · LittleHours' };

export default function SignInPage() {
    return <SignInForm appleEnabled={isAppleConfigured()} newUserHref={onboardingEnabled() ? '/welcome' : '/sign-up'} />;
}
