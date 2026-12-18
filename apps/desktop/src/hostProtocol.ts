/**
 * The wire between the main process and the workspace host.
 *
 * Three message kinds. Requests and responses are the obvious pair;
 * notifications exist because some of what the host produces is not an
 * answer to anything — a pre-commit hook's log, a repository changing — and
 * arrives whenever it arrives.
 *
 * Deliberately structural rather than a class hierarchy: this crosses a
 * process boundary as plain JSON, so anything that cannot survive
 * `structuredClone` cannot be in it.
 */

/** main → host: run this and reply. */
export interface HostRequest {
  readonly kind: "request";
  readonly id: number;
  readonly method: string;
  readonly params: unknown;
}

/** host → main: the answer, with failure as a value rather than a throw. */
export interface HostResponse {
  readonly kind: "response";
  readonly id: number;
  readonly ok: boolean;
  readonly value?: unknown;
  readonly error?: string;
}

/**
 * host → main: something that happened, addressed to a renderer channel.
 *
 * The channel is carried rather than inferred so main stays a pipe — it
 * forwards whatever arrives without a case per event type.
 */
export interface HostNotification {
  readonly kind: "notify";
  readonly channel: string;
  readonly payload: unknown;
}

export type ToHost = HostRequest;
export type FromHost = HostResponse | HostNotification;

export { HOST_CHANNELS } from "./workspace/index.js";
