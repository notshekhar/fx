/** What came back from a send, and what its scripts did. */
import type { HeaderPair } from "./collection";

export interface ApiResponse {
    readonly status: number;
    readonly statusText: string;
    readonly headers: readonly HeaderPair[];
    readonly contentType: string;
    /** The body as text, or null for bytes that aren't text. */
    readonly text: string | null;
    /** The bytes, only for a body that isn't text. */
    readonly base64: string | null;
    /** The body was longer than is shown. */
    readonly cut: boolean;
    /** The whole body's bytes. */
    readonly size: number;
    readonly durationMs: number;
    /** Where it ended up, after redirects. */
    readonly url: string;
}

export interface ScriptLog {
    readonly phase: string;
    readonly level: string;
    readonly text: string;
}

export interface TestResult {
    readonly name: string;
    readonly passed: boolean;
    readonly error: string | null;
}

export interface ScriptReport {
    readonly logs: readonly ScriptLog[];
    readonly tests: readonly TestResult[];
    readonly errors: readonly string[];
    /** Variables the scripts set, as lines to read. */
    readonly changed: readonly string[];
}

/** What went out, with every variable filled in. */
export interface SentRequest {
    readonly method: string;
    readonly url: string;
    readonly headers: readonly HeaderPair[];
    /** The body as text, or null for one that is empty or bytes. */
    readonly body: string | null;
}

export interface SendResult {
    readonly response: ApiResponse | null;
    /** Why there is no response. */
    readonly error: string | null;
    readonly skipped: boolean;
    readonly report: ScriptReport;
    readonly sent: SentRequest | null;
}

export interface StreamEvent {
    readonly index: number;
    /** Since the stream opened. */
    readonly offsetMs: number;
    readonly event: string;
    readonly data: string;
    readonly id: string | null;
}

export type RunStatus = "pending" | "running" | "passed" | "failed" | "error" | "skipped";

export interface RunProgress {
    readonly runId: string;
    readonly path: string;
    readonly status: RunStatus;
    readonly result: SendResult | null;
}

export interface SocketFrame {
    readonly index: number;
    readonly offsetMs: number;
    readonly direction: "sent" | "received" | "system";
    readonly text: string;
    readonly binary: boolean;
    readonly size: number;
    /** Socket.IO's event name. */
    readonly event: string | null;
}

export type SocketStatus = "connecting" | "open" | "closed" | "failed";

export interface HistoryEntry {
    readonly id: string;
    readonly at: number;
    readonly name: string;
    readonly method: string;
    readonly url: string;
    readonly status: number | null;
    readonly error: string | null;
    readonly durationMs: number;
    readonly size: number;
    readonly root: string | null;
    readonly requestPath: string | null;
    readonly environment: string | null;
}

export interface HistoryDetail extends HistoryEntry {
    readonly sent: SentRequest;
    /** The start of the response's body. */
    readonly responseText: string | null;
    readonly contentType: string;
}

export const COPY_FORMATS = ["curl", "fetch", "python", "httpie", "http", "url"] as const;
export type CopyFormat = (typeof COPY_FORMATS)[number];
