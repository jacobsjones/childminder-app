'use client';
import { Mic, Square } from 'lucide-react';
import styles from '@/components/onboarding/Onboarding.module.css';

/**
 * The big "answer by voice" button on each first-run question. `voice` is
 * what useSpeechInput returns; `message` shows what went wrong or what was
 * heard but not understood.
 */
export default function VoiceButton({ voice, label = 'Tap and say your answer', message }) {
    if (!voice.supported) return null;
    const listening = voice.isListening;
    return (
        <div className={styles.voice}>
            <button
                type="button"
                className={`${styles.mic} ${listening ? styles.listening : ''}`}
                onClick={voice.toggleListening}
                aria-pressed={listening}
                aria-label={listening ? 'Stop listening' : 'Answer by voice'}
            >
                {listening ? <Square size={26} fill="currentColor" aria-hidden="true" /> : <Mic size={32} aria-hidden="true" />}
            </button>
            <p className={styles.micLabel} aria-live="polite">
                {listening ? 'Listening… tap when you’re done' : label}
            </p>
            {message && !listening && <p className={styles.voiceMessage} role="status">{message}</p>}
        </div>
    );
}

/** The small "or type it" line between the mic and the text box. */
export function OrType({ show }) {
    return show ? <p className={styles.orType}><span>or type it</span></p> : null;
}
