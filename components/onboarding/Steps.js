'use client';
import { useState } from 'react';
import { tapHaptic } from '@/lib/haptics';
import { parseRate } from '@/lib/onboarding/schema';
import { spokenChoice, spokenFirstName, spokenName, spokenRate, spokenText, spokenYesNo } from '@/lib/onboarding/voice';
import useSpeechInput, { voiceInputAvailable } from '@/components/useSpeechInput';
import VoiceButton, { OrType } from '@/components/onboarding/VoiceButton';
import styles from '@/components/onboarding/Onboarding.module.css';

// One component per kind of first-run step. Each gets the step definition,
// the question text, the current answer (value) and onAnswer(value).

/**
 * Voice input for one question. `read` turns what was heard into an answer
 * (or a falsy value when it can't); `apply` receives it. Otherwise the screen
 * shows what was heard, so it can be fixed by hand.
 */
function useVoiceAnswer({ read, apply, notUnderstood }) {
    const [message, setMessage] = useState('');
    // Steps mount in the browser only, so this can run during render: when
    // voice works the keyboard stays down and the mic leads.
    const [canSpeak] = useState(() => voiceInputAvailable());
    const voice = useSpeechInput({
        onTranscript: (heard) => {
            const result = read(heard);
            // false is an answer ("no"); only null, undefined or '' mean not understood.
            if (result === null || result === undefined || result === '') {
                setMessage(notUnderstood(heard));
            } else {
                setMessage('');
                apply(result);
            }
        },
        onError: setMessage,
    });
    return { voice, message, canSpeak };
}

function Question({ headingRef, children }) {
    return <h1 ref={headingRef} tabIndex={-1} className={styles.question}>{children}</h1>;
}

function Hint({ children, id }) {
    return children ? <p id={id} className={styles.hint}>{children}</p> : null;
}

function Continue({ disabled, children = 'Continue' }) {
    return (
        <div className={styles.footer}>
            <button type="submit" className="btn btn-primary btn-lg" disabled={disabled}>{children}</button>
        </div>
    );
}

export function WelcomeStep({ onAnswer, headingRef }) {
    return (
        <div className={styles.welcome}>
            <GardenArt />
            <Question headingRef={headingRef}>Your hours and invoices, looked after</Question>
            <p className={styles.hint}>Answer a few quick questions, by voice or by typing, and your first invoice is ready to go. It takes about a minute, and you only make an account at the end.</p>
            <div className={styles.footer}>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => { tapHaptic(); onAnswer(); }}>
                    Get started
                </button>
            </div>
        </div>
    );
}

export function TextStep({ step, question, value, onAnswer, headingRef }) {
    // The business name arrives pre-filled from their first name.
    const [text, setText] = useState(value ?? '');
    const trimmed = text.trim();
    const hintId = `${step.id}-hint`;
    const { voice, message, canSpeak } = useVoiceAnswer({
        read: step.field === 'name' ? spokenName : spokenText,
        apply: setText,
        notUnderstood: () => 'Didn’t catch that. Try again, or type it.',
    });
    return (
        <form onSubmit={(e) => { e.preventDefault(); if (trimmed) onAnswer(trimmed); }} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <Question headingRef={headingRef}>{question}</Question>
            <Hint id={hintId}>{step.hint}</Hint>
            <VoiceButton voice={voice} message={message} />
            <OrType show={voice.supported} />
            <label htmlFor={step.id} className={styles.srOnly}>{question}</label>
            <input
                id={step.id}
                className={styles.bigInput}
                type="text"
                autoComplete={step.autoComplete}
                autoCapitalize="words"
                aria-describedby={hintId}
                maxLength={step.maxLength}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={step.field === 'businessName' ? 'e.g. Little Acorns Childcare' : ''}
                autoFocus={!canSpeak}
                enterKeyHint="next"
            />
            <Continue disabled={!trimmed} />
        </form>
    );
}

export function ChoiceStep({ step, question, value, onAnswer, headingRef }) {
    const [picked, setPicked] = useState(value);
    const choose = (option) => {
        tapHaptic();
        setPicked(option);
        // A moment to see the choice land before moving on.
        setTimeout(() => onAnswer(option), 180);
    };
    const { voice, message } = useVoiceAnswer({
        read: (heard) => spokenChoice(heard, step.options.map((o) => o.value)),
        apply: choose,
        notUnderstood: (heard) => `Heard “${heard}”. Say one of the options below, or tap it.`,
    });
    return (
        <>
            <Question headingRef={headingRef}>{question}</Question>
            <Hint>{step.hint}</Hint>
            <VoiceButton voice={voice} message={message} label="Tap and say which one" />
            {voice.supported && <p className={styles.orType}><span>or tap one</span></p>}
            <div className={styles.options} role="group" aria-label={question}>
                {step.options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        className={styles.option}
                        aria-pressed={picked === option.value}
                        onClick={() => choose(option.value)}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
        </>
    );
}

export function RateStep({ step, question, value, onAnswer, headingRef }) {
    const [text, setText] = useState(value == null ? '' : value.toFixed(2));
    const rate = parseRate(text);
    const showError = text !== '' && rate === null;
    const { voice, message, canSpeak } = useVoiceAnswer({
        read: spokenRate,
        apply: (heard) => setText(heard.toFixed(2)),
        notUnderstood: (heard) => `Heard “${heard}”. Try saying “six pounds fifty”, or type it.`,
    });
    return (
        <form onSubmit={(e) => { e.preventDefault(); if (rate !== null) onAnswer(rate); }} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <Question headingRef={headingRef}>{question}</Question>
            <Hint id="rate-hint">{step.hint}</Hint>
            <VoiceButton voice={voice} message={message} label="Tap and say your rate" />
            <div className={styles.rate}>
                <span aria-hidden="true">£</span>
                <label htmlFor="rate" className={styles.srOnly}>Hourly rate in pounds</label>
                <input
                    id="rate"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-describedby="rate-hint"
                    aria-invalid={showError}
                    placeholder="0.00"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    autoFocus={!canSpeak}
                    enterKeyHint="next"
                />
                <span className={styles.perHour}>an hour</span>
            </div>
            {showError && <p className={styles.error} role="alert" style={{ textAlign: 'center' }}>Enter an amount up to £100, like 6.50.</p>}
            <Continue disabled={rate === null} />
        </form>
    );
}

export function ChildStep({ step, question, value, onAnswer, headingRef }) {
    const [name, setName] = useState(value?.name ?? '');
    const trimmed = name.trim();
    const { voice, message, canSpeak } = useVoiceAnswer({
        read: spokenFirstName,
        apply: setName,
        notUnderstood: () => 'Didn’t catch that. Try again, or type it.',
    });
    return (
        <form onSubmit={(e) => { e.preventDefault(); if (trimmed) onAnswer({ name: trimmed }); }} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <Question headingRef={headingRef}>{question}</Question>
            <Hint id="child-hint">{step.hint}</Hint>
            <VoiceButton voice={voice} message={message} label="Tap and say their name" />
            <OrType show={voice.supported} />
            <label htmlFor="child-name" className={styles.srOnly}>Child’s first name</label>
            <input
                id="child-name"
                className={styles.bigInput}
                type="text"
                autoComplete="off"
                autoCapitalize="words"
                aria-describedby="child-hint"
                maxLength={80}
                placeholder="First name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus={!canSpeak}
                enterKeyHint="next"
            />
            <Continue disabled={!trimmed} />
        </form>
    );
}

export function RemindersStep({ step, question, onAnswer, headingRef }) {
    const { voice, message } = useVoiceAnswer({
        read: spokenYesNo,
        apply: onAnswer,
        notUnderstood: (heard) => `Heard “${heard}”. Say yes or not now, or tap below.`,
    });
    return (
        <>
            <Question headingRef={headingRef}>{question}</Question>
            <Hint>{step.hint}</Hint>
            {voice.supported ? <VoiceButton voice={voice} message={message} label="Tap and say yes or no" /> : <BellArt />}
            <div className={styles.footer}>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => { tapHaptic(); onAnswer(true); }}>
                    Yes, remind me
                </button>
                <button type="button" className="btn btn-ghost btn-lg" onClick={() => onAnswer(false)}>
                    Not now
                </button>
                <p className={styles.hint} style={{ textAlign: 'center', margin: '0.25rem auto 0', fontSize: '0.85rem' }}>
                    Your iPhone asks for permission once your account is ready.
                </p>
            </div>
        </>
    );
}

const money = (n) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const EXAMPLE_HOURS = 20;

export function PreviewStep({ answers, onAnswer, headingRef, firstName }) {
    const rate = answers.defaultRate ?? 0;
    const from = answers.businessName || answers.name;
    const child = answers.firstChild?.name;
    return (
        <>
            <Question headingRef={headingRef}>{firstName ? `Here’s your first invoice, ${firstName}` : 'Here’s your first invoice'}</Question>
            <div className={styles.invoice} aria-label="Invoice preview">
                <div className={styles.invoiceFrom}>{from}</div>
                <div className={styles.invoiceFor}>Invoice for {child || 'your first child'}</div>
                <div className={styles.invoiceLine}>
                    <span>{EXAMPLE_HOURS} hours × {money(rate)}</span>
                    <span className={styles.invoiceTotal}>{money(EXAMPLE_HOURS * rate)}</span>
                </div>
                <p className={styles.invoiceNote}>Example hours. Yours add up as you log them, and the invoice is ready at the end of the month.</p>
            </div>
            {child && (
                <>
                    <div className={styles.sprout} aria-hidden="true">{child.charAt(0).toUpperCase()}</div>
                    <p className={styles.sproutLabel}>{child} will be waiting in your garden.</p>
                </>
            )}
            <div className={styles.footer}>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => { tapHaptic(); onAnswer(); }}>
                    Save my setup
                </button>
            </div>
        </>
    );
}

function GardenArt() {
    return (
        <svg className={styles.art} viewBox="0 0 360 270" aria-hidden="true">
            <circle cx="282" cy="66" r="34" fill="var(--sun-soft)" />
            <circle cx="282" cy="66" r="22" fill="oklch(0.86 0.13 90)" />
            <ellipse cx="86" cy="70" rx="38" ry="12" fill="var(--surface)" opacity="0.9" />
            <ellipse cx="112" cy="62" rx="24" ry="12" fill="var(--surface)" opacity="0.9" />
            <path d="M0 196 C70 160 140 214 210 186 C270 162 320 190 360 180 L360 270 L0 270 Z" fill="var(--leaf-soft)" />
            <path d="M0 228 C100 204 230 248 360 222 L360 270 L0 270 Z" fill="var(--leaf)" opacity="0.35" />
            {[
                { x: 104, h: 64, fill: 'var(--leaf)' },
                { x: 180, h: 88, fill: 'var(--sky)' },
                { x: 256, h: 56, fill: 'var(--leaf)' },
            ].map(({ x, h, fill }) => (
                <g key={x}>
                    <path d={`M${x} 236 C${x - 4} ${236 - h / 2} ${x + 4} ${236 - h / 2} ${x} ${236 - h}`} stroke="var(--leaf-deep)" strokeWidth="3" fill="none" strokeLinecap="round" />
                    <path d={`M${x} ${236 - h * 0.45} C${x + 14} ${226 - h * 0.45} ${x + 22} ${234 - h * 0.45} ${x + 24} ${240 - h * 0.45} C${x + 12} ${244 - h * 0.45} ${x + 4} ${240 - h * 0.45} ${x} ${236 - h * 0.45}Z`} fill="var(--leaf)" />
                    <ellipse cx={x} cy={236 - h - 14} rx="17" ry="16" fill={fill} />
                </g>
            ))}
        </svg>
    );
}

function BellArt() {
    return (
        <svg viewBox="0 0 120 120" width="120" height="120" style={{ margin: '1rem auto 0', display: 'block' }} aria-hidden="true">
            <circle cx="60" cy="60" r="54" fill="var(--sun-soft)" />
            <path d="M60 30c-13 0-22 10-22 23v14l-7 10h58l-7-10V53c0-13-9-23-22-23z" fill="var(--sun-deep)" />
            <circle cx="60" cy="84" r="7" fill="var(--sun-deep)" />
        </svg>
    );
}
