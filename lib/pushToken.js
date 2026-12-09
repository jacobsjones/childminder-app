/** An APNs device token: hex, 64 characters today; Apple may make them longer. */
export function parsePushToken(value) {
    return typeof value === 'string' && /^[0-9a-f]{32,256}$/i.test(value) ? value.toLowerCase() : null;
}
