// Voice chat volume on the player's own client. Voice chat plays outside the game's sound engine, so the
// game's volume settings never reach it; Voice.setVolume does (1 is normal, 4 the most).
//
// Two keys from the server's config (voiceVolume.upKey and downKey, Page Up and Page Down by default) turn
// the voices up or down by voiceVolume.step percent. A small panel shows the percentage at the top left for
// a moment, without taking focus: the player keeps moving and no cursor shows. The server keeps the choice
// for the player's account.

export const VOICE_VOLUME_MAX = 4;
export const VOICE_PANEL_URL = "fw://resources/hmp-audio/dist/voice.html";
const PANEL_MS = 1500;

export interface NativeVoice {
    setVolume(volume: number): unknown;
}

export interface VoiceWeb {
    createView(url: string, options?: { focus?: boolean }): number;
    destroyView(view: number): boolean;
    on(view: number, eventName: string, listener: (payload?: unknown) => unknown): void;
    emit(view: number, eventName: string, payload?: unknown): boolean;
}

export interface VoiceKeys {
    bind(key: string, state: "down", handler: () => void): boolean;
    unbind(key: string, state: "down", handler: () => void): boolean;
}

export interface VoiceVolumeOptions {
    voice: NativeVoice | null;
    web: VoiceWeb;
    keys: VoiceKeys;
    emitServer(eventName: string, payload: string): void;
    after(handler: () => void, ms: number): unknown;
    cancel(timer: unknown): void;
    warn?(message: string): void;
    debug?(message: string): void;
}

export interface VoiceVolumeKeys {
    upKey: string;
    downKey: string;
    /** Percent per press. */
    step: number;
}

export function clampVoiceVolume(value: unknown): number | null {
    const volume = Number(value);
    if (!Number.isFinite(volume)) return null;
    return Math.round(Math.max(0, Math.min(VOICE_VOLUME_MAX, volume)) * 100) / 100;
}

/** One press up (positive) or down (negative) moves the volume by `step` percent. */
export function stepVoiceVolume(current: number, direction: number, step: number): number {
    return clampVoiceVolume(current + Math.sign(direction) * (step / 100)) ?? current;
}

export function createVoiceVolume(options: VoiceVolumeOptions) {
    let volume = 1;
    let view = -1;
    let ready = false;
    let hideTimer: unknown = null;
    let changed = false;
    let bound: VoiceVolumeKeys | null = null;
    const up = () => press(1);
    const down = () => press(-1);

    function apply(value: unknown): boolean {
        const next = clampVoiceVolume(value);
        if (next === null || !options.voice) return false;
        volume = next;
        try { options.voice.setVolume(volume); } catch { return false; }
        return true;
    }

    function show(): void {
        if (view !== -1 && ready) options.web.emit(view, "voice:show", { volume, max: VOICE_VOLUME_MAX });
    }

    function hide(): void {
        hideTimer = null;
        if (view !== -1) {
            try { options.web.destroyView(view); } catch {}
            view = -1;
            ready = false;
        }
        if (changed) options.emitServer("hmp-audio:voice-volume", JSON.stringify({ volume }));
        changed = false;
    }

    function press(direction: number): void {
        if (!bound || !apply(stepVoiceVolume(volume, direction, bound.step))) return;
        options.debug?.(`Voice volume ${Math.round(volume * 100)} %`);
        changed = true;
        if (view === -1) {
            ready = false;
            view = options.web.createView(VOICE_PANEL_URL, { focus: false });
            options.web.on(view, "voice:ready", () => {
                ready = true;
                show();
            });
        }
        show();
        if (hideTimer !== null) options.cancel(hideTimer);
        hideTimer = options.after(hide, PANEL_MS);
    }

    function unbind(): void {
        if (!bound) return;
        try { options.keys.unbind(bound.upKey, "down", up); } catch {}
        try { options.keys.unbind(bound.downKey, "down", down); } catch {}
        bound = null;
    }

    /** Binds the server's keys; a key the host does not know is warned about and left unbound. */
    function configure(keys: VoiceVolumeKeys): boolean {
        unbind();
        const step = Number(keys?.step);
        if (!keys || typeof keys.upKey !== "string" || typeof keys.downKey !== "string" || !(step >= 1 && step <= 100)) return false;
        bound = { upKey: keys.upKey, downKey: keys.downKey, step };
        for (const [key, handler] of [[bound.upKey, up], [bound.downKey, down]] as const) {
            try {
                options.keys.bind(key, "down", handler);
            } catch (error) {
                options.warn?.(`Could not bind the voice volume key '${key}': ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        return true;
    }

    function stop(): void {
        unbind();
        if (hideTimer !== null) options.cancel(hideTimer);
        hide();
    }

    return {
        apply,
        configure,
        press,
        stop,
        volume: () => volume,
        isShown: () => view !== -1,
    };
}
