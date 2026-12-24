/** Open collections and what is in them. */

export interface RequestNode {
    readonly kind: "request";
    readonly path: string;
    readonly name: string;
    readonly type: string;
    /** A `websocket` request that speaks Socket.IO. */
    readonly socketIO: boolean;
    readonly method: string;
    readonly url: string;
    readonly seq: number;
    /** The start of its description and docs, for search. */
    readonly about: string;
}

export interface FolderNode {
    readonly kind: "folder";
    readonly path: string;
    readonly name: string;
    readonly seq: number;
    readonly children: readonly TreeNode[];
}

export type TreeNode = RequestNode | FolderNode;

export interface EnvironmentRef {
    readonly name: string;
    readonly path: string;
}

export interface Collection {
    /** The folder, which is also its id. */
    readonly root: string;
    readonly name: string;
    readonly nodes: readonly TreeNode[];
    readonly environments: readonly EnvironmentRef[];
    /** The chosen environment's name. */
    readonly environment: string | null;
    /** Why it can't be read (the folder was moved). */
    readonly error: string | null;
    readonly mock: MockState;
}

export interface MockSettings {
    readonly port: number;
    readonly cors: boolean;
    /** Reachable from other devices on the network. */
    readonly lan: boolean;
    readonly delayMs: number;
    /** Requests sent from oren go to the mock instead of the real host. */
    readonly routeRequests: boolean;
    readonly forwardUnmatched: boolean;
    /** Where unmatched requests go; may use `{{variables}}`. */
    readonly forwardTo: string;
}

export interface MockState extends MockSettings {
    readonly running: boolean;
    readonly url: string;
    readonly error: string | null;
}

export type MockSource = "example" | "recorded" | "forwarded" | "not-found" | "no-example" | "preflight" | "error" | "socket";

export interface MockLogEntry {
    readonly id: string;
    readonly at: number;
    readonly method: string;
    readonly path: string;
    readonly status: number;
    readonly durationMs: number;
    readonly source: MockSource;
    readonly route: string | null;
    /** The request file that answered. */
    readonly requestPath: string | null;
    /** The example's name, or what a socket did. */
    readonly note: string | null;
    readonly requestHeaders: readonly HeaderPair[];
    readonly requestBody: string;
    readonly responseHeaders: readonly HeaderPair[];
    readonly responseBody: string;
}

export interface MockClient {
    readonly id: string;
    readonly path: string;
    readonly connectedAt: number;
}

export type HeaderPair = readonly [name: string, value: string];
