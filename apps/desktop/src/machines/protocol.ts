/** What two oren machines say to each other over Tailscale. */

/** The tailnet port every oren listens on, so one can find another without being told. */
export const MACHINES_PORT = 47733;
/** Bumped when an older oren could no longer work with this one. */
export const MACHINES_PROTOCOL = 1;

export const MACHINE_PATH = "/oren/machine";
export const PAIR_PATH = "/oren/pair";
export const SOCKET_PATH = "/oren/socket";

/** Proves a loopback request came through oren's own Tailscale process (native/tailnet/proxy.go). */
export const SECRET_HEADER = "x-oren-tailnet-secret";

/** Says which MACHINES_PROTOCOL the dialing oren speaks: either side may have updated since they paired. */
export const PROTOCOL_HEADER = "x-oren-protocol";

/** Calls for the other machine's workspace host (files, git, terminals) carry this prefix. */
export const WORKSPACE_PREFIX = "workspace.";

/** Who an oren is. Answered before pairing, so it says nothing private. */
export interface MachineIdentity {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly protocol: number;
}

export interface PairRequest {
  readonly code: string;
  readonly device: { readonly id: string; readonly name: string };
}

export interface PairAnswer {
  readonly machine: MachineIdentity;
  readonly token: string;
}

export interface RequestFrame {
  readonly id: number;
  readonly method: string;
  readonly params?: unknown;
}

export type AnswerFrame = { readonly id: number; readonly result: unknown } | { readonly id: number; readonly error: string };

/** Something that happened there: news from core, or output from its workspace host. */
export type EventFrame =
  | { readonly event: "notification"; readonly method: string; readonly params: unknown }
  | { readonly event: "workspace"; readonly channel: string; readonly payload: unknown };

/** The methods the machine server answers itself, for keeping copies in step. */
export const MACHINE_METHODS = {
  /** `{ sessionIds }`: whose events to send here. */
  follow: "machine.follow",
  /** `{ sessionId, since? }` → `ThreadCopy | null`. */
  thread: "machine.thread",
  /** `{ threads: { [id]: version } }` → `SyncAnswer`. */
  sync: "machine.sync",
  /** `FileChunk` → `{ path }`: a file dropped into a thread that runs there. */
  receiveFile: "machine.receiveFile",
} as const;

export interface SyncAnswer {
  /** Changed since the copy was made, or children of its threads it has never seen. */
  readonly changed: readonly string[];
  /** Deleted there. */
  readonly gone: readonly string[];
  /** Read by orens up to 0.10.1; newer ones ask for the machine's own list. */
  readonly running: readonly string[];
}

/** A piece of a file, or of one in a folder. Pieces of one file arrive in order. */
export interface FileChunk {
  /** Files dropped together share a folder there, of this name. */
  readonly transfer: string;
  /** Path inside that folder, `/` between its parts. */
  readonly name: string;
  readonly first: boolean;
  /** Base64. */
  readonly data: string;
}

/** Bytes (an image a file panel shows) travel as base64; the renderer reads `$bytes` back (workspaceBridges.ts). */
export function encodeFrame(frame: RequestFrame | AnswerFrame | EventFrame): string {
  return JSON.stringify(frame, (_key, value: unknown) =>
    value instanceof Uint8Array ? { $bytes: Buffer.from(value).toString("base64") } : value,
  );
}

export function canWorkWith(identity: MachineIdentity): boolean {
  return identity.protocol === MACHINES_PROTOCOL;
}

/** Which side to update when two machines can't talk. */
export function versionProblem(identity: MachineIdentity): string {
  const outdated = identity.protocol < MACHINES_PROTOCOL ? identity.name : "this machine";
  return `${identity.name} runs oren ${identity.version}, which this oren can't work with. Update oren on ${outdated}.`;
}
