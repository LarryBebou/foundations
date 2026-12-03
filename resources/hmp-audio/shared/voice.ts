// Voice chat volume as Voice.setVolume takes it: 1 is normal, 4 the most. The client and the server round it
// the same way, so a volume comes back from a reconnect exactly as the player left it.
export const VOICE_VOLUME_MAX = 4;

/** Clamps to 0-4 and keeps two decimals (1 % of normal); null for anything that is not a number. */
export function roundVoiceVolume(value: unknown): number | null {
    if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
    const volume = Number(value);
    if (!Number.isFinite(volume)) return null;
    return Math.round(Math.max(0, Math.min(VOICE_VOLUME_MAX, volume)) * 100) / 100;
}
