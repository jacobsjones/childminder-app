'use client';
import { Capacitor, registerPlugin } from '@capacitor/core';

// Native plugin compiled into the iOS app (ios/App/App/SceneDelegate.swift).
// authorize() shows the Sign in with Apple sheet and resolves with
// { identityToken, authorizationCode, name, email }. Builds before account
// deletion revoked Apple sign-ins return no authorizationCode.
export const NativeAppleSignIn = registerPlugin('AppleSignIn');

export function hasNativeAppleSignIn() {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('AppleSignIn');
}
