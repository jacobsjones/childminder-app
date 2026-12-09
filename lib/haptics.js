'use client';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

// Small taps from the iPhone's Taptic Engine to confirm actions. Does
// nothing on the website or in an older app build without the plugin.

const available = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Haptics');
const quietly = (promise) => promise.catch(() => {});

/** A light tap: a toggle flipped, listening started. */
export function tapHaptic() {
    if (available()) quietly(Haptics.impact({ style: ImpactStyle.Light }));
}

/** Something saved or sent. */
export function successHaptic() {
    if (available()) quietly(Haptics.notification({ type: NotificationType.Success }));
}

/** Something failed. */
export function errorHaptic() {
    if (available()) quietly(Haptics.notification({ type: NotificationType.Error }));
}
