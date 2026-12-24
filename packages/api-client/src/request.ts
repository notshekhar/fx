/** One request as it is edited. The core turns it into the file's YAML and back. */

/** A row of a name/value table: headers, params, variables, form fields. */
export interface Row {
    readonly name: string;
    readonly value: string;
    readonly enabled: boolean;
    /** What a multipart part says it is, where the file says so. */
    readonly contentType?: string;
    /** Where the row stood in the file, so what oren doesn't edit (a description, a type) stays with it. */
    readonly origin?: number;
}

export interface Auth {
    /** `inherit`, `none`, `bearer` or `basic`; another tool's mode is kept as it is written. */
    readonly mode: string;
    readonly token: string;
    readonly username: string;
    readonly password: string;
}

export interface Scripts {
    readonly pre: string;
    readonly post: string;
    readonly tests: string;
}

/** Every mode keeps its own text, so trying another one loses nothing. */
export interface Body {
    /** `none`, `json`, `text`, `xml`, `form-urlencoded`, `multipart-form`, `file` or `graphql`. */
    readonly mode: string;
    readonly json: string;
    readonly text: string;
    readonly xml: string;
    readonly form: readonly Row[];
    /** A value of `@file(a|b)` sends those files. */
    readonly multipart: readonly Row[];
    readonly filePath: string;
    readonly fileContentType: string;
    readonly query: string;
    readonly queryVariables: string;
}

export interface Assertion {
    readonly expression: string;
    readonly operator: string;
    readonly value: string;
    readonly enabled: boolean;
    readonly origin?: number;
}

export type RuleSource = "query" | "header" | "param" | "body";

/** "Answer with this example only when …". */
export interface MockRule {
    readonly source: RuleSource;
    readonly name: string;
    /** `*` present, `!` absent, `/regex/`, or the text itself. */
    readonly value: string;
    readonly enabled: boolean;
}

/** A saved response, which the mock server answers with. */
export interface Example {
    readonly name: string;
    readonly status: number;
    readonly headers: readonly Row[];
    /** `json`, `text`, `xml`, `html` or `sse`. */
    readonly bodyType: string;
    readonly body: string;
    readonly delayMs: number;
    readonly isDefault: boolean;
    readonly rules: readonly MockRule[];
    /** `sse`: the gap between events, and whether to start over after the last. */
    readonly intervalMs: number;
    readonly loop: boolean;
    readonly origin?: number;
}

export interface SocketMessage {
    readonly name: string;
    /** `json`, `text` or `hex`. */
    readonly type: string;
    readonly data: string;
    /** Socket.IO's event name. */
    readonly event: string;
    readonly origin?: number;
}

/** "When a message matches …, reply with …". */
export interface SocketReply {
    /** Text it contains, `/regex/`, or `json.path=value`; empty matches everything. */
    readonly match: string;
    readonly type: string;
    readonly data: string;
    readonly event: string;
    readonly delayMs: number;
    readonly enabled: boolean;
    readonly origin?: number;
}

export interface SocketMock {
    readonly echo: boolean;
    readonly onConnect: readonly SocketMessage[];
    readonly replies: readonly SocketReply[];
}

export interface RequestDraft {
    readonly name: string;
    /** `http`, `graphql`, `websocket` or `udp`. Another tool's (`grpc`) is listed, but can't be edited or sent. */
    readonly type: string;
    readonly seq: number;
    readonly method: string;
    readonly url: string;
    readonly params: readonly Row[];
    /** The `:name` segments of the URL. */
    readonly pathParams: readonly Row[];
    readonly headers: readonly Row[];
    readonly body: Body;
    readonly auth: Auth;
    readonly variables: readonly Row[];
    readonly scripts: Scripts;
    readonly assertions: readonly Assertion[];
    readonly docs: string;
    readonly examples: readonly Example[];
    readonly messages: readonly SocketMessage[];
    readonly socketIO: boolean;
    readonly socketMock: SocketMock;
}

/** What a collection or folder shares with every request in it. */
export interface ScopeDraft {
    readonly name: string;
    readonly headers: readonly Row[];
    readonly variables: readonly Row[];
    readonly auth: Auth;
    readonly scripts: Scripts;
}

export interface EnvironmentRow extends Row {
    readonly secret: boolean;
}

export interface EnvironmentDraft {
    readonly name: string;
    readonly variables: readonly EnvironmentRow[];
}
