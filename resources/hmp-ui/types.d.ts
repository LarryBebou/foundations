export type HmpUiTone = "inform" | "success" | "warning" | "error";

export interface HmpUiNotification {
    title?: string;
    description: string;
    tone?: HmpUiTone;
    duration?: number;
}

export interface HmpUiAlert {
    title: string;
    content?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    cancel?: boolean;
    timeoutMs?: number;
}

export interface HmpUiSelectOption {
    label: string;
    value: string;
    description?: string;
}

export interface HmpUiInputField {
    name: string;
    label: string;
    type?: "text" | "password" | "textarea" | "number" | "range" | "checkbox" | "select";
    description?: string;
    placeholder?: string;
    required?: boolean;
    default?: string | number | boolean;
    /** Required for `range`. */
    min?: number;
    /** Required for `range`. */
    max?: number;
    /** `number` and `range` only; submitted values must land on a step from `min`. */
    step?: number;
    /** `range` only: a short suffix shown beside the live value, such as "cm". */
    unit?: string;
    options?: HmpUiSelectOption[];
    /** Adds client-side filtering for large option catalogs. */
    searchable?: boolean;
}

export interface HmpUiInputDialog {
    title: string;
    fields: HmpUiInputField[];
    submitLabel?: string;
    cancelLabel?: string;
    allowCancel?: boolean;
    timeoutMs?: number;
    /** Set by `input()` when an `onChange` handler is supplied; the page then reports edits as they happen. */
    live?: boolean;
}

export type HmpUiInputValue = string | number | boolean;
export type HmpUiInputResult = Record<string, HmpUiInputValue>;

export interface HmpUiInputOptions {
    /**
     * Called while the dialog is open whenever a `number`, `range`, `checkbox` or `select` field changes,
     * with the value already validated against that field. Text fields only report on submit.
     */
    onChange?(name: string, value: HmpUiInputValue): void;
}

export interface HmpUiContextMetadata {
    label: string;
    value: string;
}

export interface HmpUiContextOption {
    id: string;
    title: string;
    /** Absolute http(s) or resource URL rendered as a decorative item icon. */
    icon?: string;
    description?: string;
    disabled?: boolean;
    tone?: HmpUiTone;
    metadata?: HmpUiContextMetadata[];
}

export interface HmpUiContextMenu {
    title: string;
    description?: string;
    options: HmpUiContextOption[];
    cancelLabel?: string;
    canClose?: boolean;
    timeoutMs?: number;
}

export interface HmpUiProgress {
    label: string;
    duration: number;
    canCancel?: boolean;
    cancelLabel?: string;
    timeoutMs?: number;
}

/**
 * A two-sided contest strip at the bottom of the screen: a tug-of-war bar between two names. It never
 * takes focus or input, follows each update with a short transition, and closes itself.
 */
export interface HmpUiContest {
    /** The viewer's own side, always drawn on the left. */
    left: string;
    /** The other side, drawn on the right. */
    right: string;
    /** How far the left side leads, 0-1: 0.5 is even, 1 has pushed all the way to the right. */
    value: number;
    /** A small caption over the bar, such as "Wand clash". */
    title?: string;
    /** A key the player presses, named as Key.bind names it; the strip shows the keyboard layout's own label for it. */
    key?: string;
    /** The words beside the key, or alone without one. */
    hint?: string;
    /** Ends the contest: the strip shows the outcome in words and closes itself after `timeoutMs`. */
    result?: "won" | "lost" | "draw";
    /** A line under the result, such as "50 health lost". */
    detail?: string;
    /** Closes itself after this long without an update: 10000 by default, 4000 once there is a result. */
    timeoutMs?: number;
}

export interface HmpUiPlayer {
    id: number;
    connected?: boolean;
    emit(eventName: string, payload?: unknown): void;
}

export interface HmpUiStatus {
    pending: number;
    players: number;
    uptimeMs: number;
}

export interface HmpUiServer<P = HmpUiPlayer> {
    notify(player: P, notification: string | HmpUiNotification): boolean;
    alert(player: P, dialog: HmpUiAlert): Promise<"confirm" | "cancel" | null>;
    input(player: P, dialog: HmpUiInputDialog, options?: HmpUiInputOptions): Promise<HmpUiInputResult | null>;
    context(player: P, menu: HmpUiContextMenu): Promise<string | null>;
    progress(player: P, progress: HmpUiProgress): Promise<boolean>;
    /** Shows or updates a player's contest strip; null closes it. `close` leaves it alone. */
    contest(player: P, contest: HmpUiContest | null): boolean;
    close(player: P, reason?: string): boolean;
    status(): HmpUiStatus;
}

export interface HmpUiClient {
    notify(notification: string | HmpUiNotification): boolean;
    alert(dialog: HmpUiAlert): Promise<"confirm" | "cancel" | null>;
    input(dialog: HmpUiInputDialog, options?: HmpUiInputOptions): Promise<HmpUiInputResult | null>;
    context(menu: HmpUiContextMenu): Promise<string | null>;
    progress(progress: HmpUiProgress): Promise<boolean>;
    /** Shows or updates the contest strip; null closes it. `close` leaves it alone. */
    contest(contest: HmpUiContest | null): boolean;
    close(reason?: string): boolean;
    status(): { ready: boolean; queued: number; active: string | null; notificationsVisible: boolean; contestVisible: boolean };
}
