import SignUpForm from '@/components/auth/SignUpForm';
import { isAppleConfigured, isAppleWebConfigured } from '@/lib/appleAuth';

export const metadata = { title: 'Create account · LittleHours' };

export default function SignUpPage() {
    return <SignUpForm appleEnabled={isAppleConfigured()} appleWebEnabled={isAppleWebConfigured()} />;
}
