import OnboardingFlow from '@/components/onboarding/OnboardingFlow';
import { isAppleConfigured, isAppleWebConfigured } from '@/lib/appleAuth';

export const metadata = { title: 'Welcome · LittleHours' };

// Only reachable when ONBOARDING_ENABLED is "true": proxy.js sends
// visitors to /sign-in otherwise.
export default function WelcomePage() {
    return <OnboardingFlow appleEnabled={isAppleConfigured()} appleWebEnabled={isAppleWebConfigured()} />;
}
