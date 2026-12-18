/**
 * Names shared by the workspace handlers and whoever hosts them — the
 * desktop's utility process, or `loop serve` over its WebSocket.
 */

/** Renderer channels the host emits on. Named here so both halves agree. */
export const HOST_CHANNELS = {
    gitAction: "loop:gitAction",
    /** A watched repository changed (see gitWatch.ts): `{ cwd }`. */
    gitChanged: "loop:gitChanged",
} as const;
