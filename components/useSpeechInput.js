'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSpeech } from '@capacitor-community/speech-recognition';
import { tapHaptic } from '@/lib/haptics';

const LANGUAGE = 'en-GB';
// Native recognition doesn't stop by itself: finish after this much quiet
// once the person has started speaking, or after MAX_LISTEN_MS in all.
const SILENCE_MS = 1500;
const MAX_LISTEN_MS = 20000;

// 'native': iOS speech recognition through the Capacitor plugin. The Web
// Speech API does not work inside the iOS app's web view.
// 'web': the browser's Web Speech API. null: no voice input available, e.g.
// an older iOS build without the plugin, or a browser without the API.
function detectMode() {
    if (typeof window === 'undefined') return null;
    if (Capacitor.isNativePlatform()) {
        return Capacitor.isPluginAvailable('SpeechRecognition') ? 'native' : null;
    }
    return window.SpeechRecognition || window.webkitSpeechRecognition ? 'web' : null;
}

/** Whether this device can take voice input at all. Call in the browser only. */
export function voiceInputAvailable() {
    return detectMode() !== null;
}

/**
 * Voice input for the assistant and the first-run questions. Calls onTranscript(text) once per utterance
 * and onError(message) when voice input can't be used.
 */
export default function useSpeechInput({ onTranscript, onError }) {
    const [mode, setMode] = useState(null);
    const [isListening, setIsListening] = useState(false);

    // Callbacks change every render; recognition events need the latest.
    const onTranscriptRef = useRef(onTranscript);
    const onErrorRef = useRef(onError);
    useEffect(() => {
        onTranscriptRef.current = onTranscript;
        onErrorRef.current = onError;
    });

    const webRecognitionRef = useRef(null);
    const nativeRef = useRef({ transcript: '', silenceTimer: null, maxTimer: null, finishing: false, listeners: [] });

    useEffect(() => {
        const timer = setTimeout(() => setMode(detectMode()), 0);
        return () => clearTimeout(timer);
    }, []);

    // ---- Web Speech API ----
    useEffect(() => {
        if (mode !== 'web') return undefined;
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new Recognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = LANGUAGE;
        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            setIsListening(false);
            if (transcript.trim()) onTranscriptRef.current(transcript);
        };
        recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            setIsListening(false);
            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                onErrorRef.current('Microphone access is turned off. You can type instead.');
            }
        };
        recognition.onend = () => setIsListening(false);
        webRecognitionRef.current = recognition;
        return () => {
            recognition.abort();
            webRecognitionRef.current = null;
        };
    }, [mode]);

    // ---- Native (iOS) ----
    const clearNativeTimers = () => {
        const state = nativeRef.current;
        clearTimeout(state.silenceTimer);
        clearTimeout(state.maxTimer);
        state.silenceTimer = null;
        state.maxTimer = null;
    };

    const removeNativeListeners = async () => {
        const handles = nativeRef.current.listeners;
        nativeRef.current.listeners = [];
        await Promise.all(handles.map((handle) => handle.remove().catch(() => {})));
    };

    const finishNative = useCallback(async (discard = false) => {
        const state = nativeRef.current;
        if (state.finishing) return;
        state.finishing = true;
        clearNativeTimers();
        try {
            await NativeSpeech.stop();
        } catch (error) {
            console.error('[Voice] Error stopping recognition:', error);
        }
        await removeNativeListeners();
        setIsListening(false);
        const transcript = state.transcript.trim();
        state.transcript = '';
        if (transcript && discard !== true) onTranscriptRef.current(transcript);
    }, []);

    const startNative = async () => {
        let permission = await NativeSpeech.checkPermissions();
        if (permission.speechRecognition !== 'granted') {
            permission = await NativeSpeech.requestPermissions();
        }
        if (permission.speechRecognition !== 'granted') {
            onErrorRef.current('Speech recognition is turned off for LittleHours. You can allow it in the iPhone Settings app, or type instead.');
            return;
        }

        const state = nativeRef.current;
        state.transcript = '';
        state.finishing = false;
        await removeNativeListeners();
        state.listeners.push(await NativeSpeech.addListener('partialResults', ({ matches }) => {
            if (!matches?.length) return;
            state.transcript = matches[0];
            clearTimeout(state.silenceTimer);
            state.silenceTimer = setTimeout(() => finishNative(), SILENCE_MS);
        }));
        state.listeners.push(await NativeSpeech.addListener('listeningState', ({ status }) => {
            if (status === 'stopped' && !state.finishing) finishNative();
        }));

        setIsListening(true);
        tapHaptic();
        state.maxTimer = setTimeout(() => finishNative(), MAX_LISTEN_MS);
        try {
            await NativeSpeech.start({ language: LANGUAGE, partialResults: true, popup: false });
        } catch (error) {
            console.error('[Voice] Error starting recognition:', error);
            clearNativeTimers();
            await removeNativeListeners();
            state.finishing = true;
            setIsListening(false);
            const message = String(error?.message || '');
            onErrorRef.current(/microphone/i.test(message)
                ? 'Microphone access is turned off for LittleHours. You can allow it in the iPhone Settings app, or type instead.'
                : 'Voice input didn’t start. Please try again, or type instead.');
        }
    };

    // Stop listening if the assistant closes mid-sentence.
    useEffect(() => () => {
        const state = nativeRef.current;
        if (state.listeners.length) {
            state.finishing = true;
            state.transcript = '';
            clearTimeout(state.silenceTimer);
            clearTimeout(state.maxTimer);
            NativeSpeech.stop().catch(() => {});
            state.listeners.forEach((handle) => handle.remove().catch(() => {}));
            state.listeners = [];
        }
    }, []);

    const toggleListening = async () => {
        if (mode === 'native') {
            if (isListening) await finishNative();
            else await startNative();
            return;
        }
        const recognition = webRecognitionRef.current;
        if (!recognition) return;
        if (isListening) {
            try {
                recognition.stop();
            } catch (error) {
                console.error('[Voice] Error stopping recognition:', error);
            }
            setIsListening(false);
        } else {
            setIsListening(true);
            try {
                recognition.start();
            } catch (error) {
                console.error('[Voice] Error starting recognition:', error);
                setIsListening(false);
            }
        }
    };

    // Stop without sending what was heard.
    const cancelListening = () => {
        if (mode === 'native') {
            finishNative(true);
        } else if (webRecognitionRef.current) {
            webRecognitionRef.current.abort();
            setIsListening(false);
        }
    };

    return { supported: mode !== null, isListening, toggleListening, cancelListening };
}
