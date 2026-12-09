'use client';
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// The iOS share sheet for invoices: the PDF is written to the app's cache
// folder and handed to UIActivityViewController (Mail, Messages, WhatsApp,
// Save to Files, Print, AirDrop…). Unlike the web share API it works from
// any tap, however long the PDF took to build.

export function nativeShareAvailable() {
    return Capacitor.isNativePlatform()
        && Capacitor.isPluginAvailable('Share')
        && Capacitor.isPluginAvailable('Filesystem');
}

function toBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

// Keep the name readable in the share sheet but safe as a file name.
const safeFileName = (name) => name.replace(/[/\\?%*:|"<>]/g, '-').trim() || 'Invoice.pdf';

/**
 * Shows the share sheet for a file. Resolves true when shared or when the
 * person closed the sheet; throws if the file couldn't be prepared.
 */
export async function shareFileNatively(file) {
    const { uri } = await Filesystem.writeFile({
        path: `shared/${safeFileName(file.name)}`,
        data: await toBase64(file),
        directory: Directory.Cache,
        recursive: true,
    });
    try {
        await Share.share({ title: file.name, files: [uri], dialogTitle: file.name });
    } catch (error) {
        if (/cancel/i.test(error?.message || '')) return true;
        throw error;
    }
    return true;
}

/** Whether this is the iOS app with the share sheet. False until mounted, so server and client render alike. */
export function useNativeShare() {
    const [available, setAvailable] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setAvailable(nativeShareAvailable()), 0);
        return () => clearTimeout(timer);
    }, []);
    return available;
}
