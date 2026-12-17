'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Capacitor } from '@capacitor/core';
import { ChevronLeft } from 'lucide-react';
import { tapHaptic } from '@/lib/haptics';
import { clearDraft, readDraft, saveDraft } from '@/lib/onboarding/draft';
import { suggestedBusinessName } from '@/lib/onboarding/schema';
import { firstName, isQuestion, visibleSteps } from '@/lib/onboarding/questions';
import { WelcomeStep, TextStep, ChoiceStep, RateStep, ChildStep, RemindersStep, PreviewStep } from '@/components/onboarding/Steps';
import AccountStep from '@/components/onboarding/AccountStep';
import styles from '@/components/onboarding/Onboarding.module.css';

// The first-run questions: one per screen, saved on the phone after each
// answer, ending with the account step. Steps are defined in
// lib/onboarding/questions.js.

const STEP_VIEWS = {
    welcome: WelcomeStep,
    text: TextStep,
    choice: ChoiceStep,
    rate: RateStep,
    child: ChildStep,
    reminders: RemindersStep,
    preview: PreviewStep,
};

export default function OnboardingFlow({ appleEnabled, appleWebEnabled }) {
    const [native, setNative] = useState(false);
    const [stepId, setStepId] = useState('welcome');
    const [answers, setAnswers] = useState({});
    const [direction, setDirection] = useState('forward');
    const headingRef = useRef(null);

    // On the phone only: which device this is, and any saved progress.
    useEffect(() => {
        const timer = setTimeout(() => {
            const isNative = Capacitor.isNativePlatform();
            setNative(isNative);
            const draft = readDraft();
            if (draft && visibleSteps({ native: isNative }).some((s) => s.id === draft.step)) {
                setAnswers(draft.answers);
                setStepId(draft.step);
            }
        }, 0);
        return () => clearTimeout(timer);
    }, []);

    const steps = visibleSteps({ native });
    const index = Math.max(0, steps.findIndex((s) => s.id === stepId));
    const step = steps[index];
    const questions = steps.filter(isQuestion);
    const answered = questions.findIndex((s) => s.id === step.id);
    const progress = isQuestion(step) ? (answered + 1) / questions.length : 1;

    // Move focus to the new question so screen readers announce it. Text
    // steps focus their own input instead, which brings up the keyboard.
    useEffect(() => {
        if (!['text', 'rate', 'child'].includes(step.kind)) headingRef.current?.focus({ preventScroll: true });
    }, [step.id, step.kind]);

    const goTo = (nextIndex, nextAnswers, dir) => {
        const next = steps[Math.min(Math.max(nextIndex, 0), steps.length - 1)];
        setDirection(dir);
        setAnswers(nextAnswers);
        setStepId(next.id);
        if (next.kind === 'welcome') clearDraft();
        else saveDraft({ step: next.id, ready: next.kind === 'account', answers: nextAnswers });
        window.scrollTo(0, 0);
    };

    /** Store this step's answer (undefined removes it) and move on. */
    const answer = (value) => {
        const nextAnswers = { ...answers };
        if (step.field) {
            if (value === undefined) delete nextAnswers[step.field];
            else nextAnswers[step.field] = value;
        }
        // Offer a business name from their first name, once.
        if (step.field === 'name' && nextAnswers.businessName === undefined) {
            nextAnswers.businessName = suggestedBusinessName(value);
        }
        goTo(index + 1, nextAnswers, 'forward');
    };

    const back = () => goTo(index - 1, answers, 'back');
    const skip = () => { tapHaptic(); answer(undefined); };

    const View = STEP_VIEWS[step.kind];
    const question = typeof step.question === 'function' ? step.question(answers) : step.question;
    const showTopBar = step.kind !== 'welcome';

    return (
        <main className={styles.shell}>
            <div className={styles.column}>
                {showTopBar && (
                    <div className={styles.topBar}>
                        <button type="button" className={styles.iconButton} onClick={back} aria-label="Back">
                            <ChevronLeft size={24} aria-hidden="true" />
                        </button>
                        <div
                            className={styles.progress}
                            role="progressbar"
                            aria-label="Setup progress"
                            aria-valuemin={0}
                            aria-valuemax={questions.length}
                            aria-valuenow={isQuestion(step) ? answered + 1 : questions.length}
                        >
                            <span style={{ transform: `scaleX(${progress})` }} />
                        </div>
                        {step.skippable ? (
                            <button type="button" className={styles.skip} onClick={skip}>Skip</button>
                        ) : <span />}
                    </div>
                )}

                <div key={step.id} className={`${styles.step} ${direction === 'back' ? styles.back : ''}`}>
                    {step.kind === 'account' ? (
                        <AccountStep
                            answers={answers}
                            appleEnabled={appleEnabled}
                            appleWebEnabled={appleWebEnabled}
                            headingRef={headingRef}
                        />
                    ) : (
                        <View
                            step={step}
                            question={question}
                            answers={answers}
                            value={step.field ? answers[step.field] : undefined}
                            onAnswer={answer}
                            headingRef={headingRef}
                            firstName={firstName(answers.name)}
                        />
                    )}
                </div>

                {step.kind === 'welcome' && (
                    <Link href="/sign-in" className={styles.textLink}>I already have an account</Link>
                )}
            </div>
        </main>
    );
}
