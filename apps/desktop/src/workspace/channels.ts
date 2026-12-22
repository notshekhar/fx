/**
 * Names shared by the workspace handlers and whoever hosts them — the
 * desktop's utility process, or `loop serve` over its WebSocket.
 */

/** Renderer channels the host emits on. Named here so both halves agree. */
export const HOST_CHANNELS = {
    /** PTY output and lifecycle (terminals.ts `TerminalOutput`). */
    terminal: "loop:terminal",
    /** The same output for the machines working on this one, which the direct terminal pipe never passes. */
    remoteTerminal: "oren:remoteTerminal",
    gitAction: "loop:gitAction",
    /** A watched repository changed (see gitWatch.ts): `{ cwd }`. */
    gitChanged: "loop:gitChanged",
    /** Script Sandbox output and exits (sandbox.ts `SandboxEvent`). */
    sandbox: "loop:sandbox",
} as const;
