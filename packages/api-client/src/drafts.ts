/** Empty requests, and the fixed choices an editor offers. */
import type { Auth, Body, RequestDraft, Row, Scripts, SocketMock } from "./request";

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"] as const;

export const OPERATORS = [
    "eq", "neq", "gt", "gte", "lt", "lte", "in", "notIn", "contains", "notContains", "length", "matches", "notMatches",
    "startsWith", "endsWith", "between", "isEmpty", "isNotEmpty", "isNull", "isUndefined", "isDefined", "isTruthy", "isFalsy",
    "isJson", "isNumber", "isString", "isBoolean", "isArray",
] as const;

/** Operators that compare with nothing. */
export function isUnary(operator: string): boolean {
    return operator.startsWith("is");
}

export const NO_AUTH: Auth = { mode: "none", token: "", username: "", password: "" };
export const NO_SCRIPTS: Scripts = { pre: "", post: "", tests: "" };
export const EMPTY_BODY: Body = {
    mode: "none", json: "", text: "", xml: "", form: [], multipart: [], filePath: "", fileContentType: "", query: "", queryVariables: "",
};
export const EMPTY_SOCKET_MOCK: SocketMock = { echo: true, onConnect: [], replies: [] };

export const EMPTY_DRAFT: RequestDraft = {
    name: "", type: "http", seq: 0, method: "GET", url: "", params: [], pathParams: [], headers: [], body: EMPTY_BODY,
    auth: NO_AUTH, variables: [], scripts: NO_SCRIPTS, assertions: [], docs: "", examples: [], messages: [],
    socketIO: false, socketMock: EMPTY_SOCKET_MOCK,
};

export function row(name = "", value = "", enabled = true): Row {
    return { name, value, enabled };
}

/** Rows worth keeping: an empty one is only the place to type the next. */
export function filledRows<R extends Row>(rows: readonly R[]): R[] {
    return rows.filter(({ name, value }) => name !== "" || value !== "");
}

export function isSocket(type: string): boolean {
    return type === "websocket" || type === "udp";
}

/** Whether oren can edit and send the type. */
export function isSupported(type: string): boolean {
    return type === "http" || type === "graphql" || isSocket(type);
}
