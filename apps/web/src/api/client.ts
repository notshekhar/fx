/** The API panel's calls into oren core (`api.*`, apps/desktop/src/core/handlers/apis.ts), and what core tells it. */
import type {
  Collection,
  CopyFormat,
  EnvironmentDraft,
  HistoryDetail,
  HistoryEntry,
  MockClient,
  MockLogEntry,
  MockSettings,
  MockState,
  RequestDraft,
  Row,
  RunProgress,
  ScopeDraft,
  SendResult,
  SocketFrame,
  SocketStatus,
  StreamEvent,
  Variable,
} from "@oren/api-client";

import { loopCall, onLoopEvent } from "~/loop/transport";

/** A file being edited, with its request where it is new to core. */
export interface RequestRef {
  readonly root: string;
  readonly path: string;
  readonly draft: RequestDraft;
}

export interface Loaded<Draft> {
  readonly draft: Draft;
  /** What the file was when it was read; a save against another one is a conflict. */
  readonly revision: string;
}

export type Saved<Draft> = (Loaded<Draft> & { readonly path: string }) | { readonly conflict: true };

export interface SaveInput<Draft> extends Loaded<Draft> {
  readonly root: string;
  readonly path: string;
  /** Writes over a file changed elsewhere. */
  readonly force: boolean;
}

export interface Suggestion {
  readonly path: string;
  readonly name: string;
}

export interface Suggestions {
  readonly project: readonly Suggestion[];
  readonly ping: readonly Suggestion[];
}

/** apps/desktop/src/apis/index.ts */
export type ApiNews =
  | { readonly kind: "collections"; readonly project: string }
  | { readonly kind: "changed"; readonly root: string }
  | { readonly kind: "mock"; readonly root: string }
  /** With no events at first, once the stream is open. */
  | { readonly kind: "stream"; readonly runId: string; readonly events: readonly StreamEvent[] }
  | ({ readonly kind: "progress" } & RunProgress)
  | { readonly kind: "socket"; readonly socketId: string; readonly status: SocketStatus; readonly frames: readonly SocketFrame[] };

type NewsOf<Kind extends ApiNews["kind"]> = Extract<ApiNews, { kind: Kind }>;

export function onApiNews<Kind extends ApiNews["kind"]>(kind: Kind, listener: (news: NewsOf<Kind>) => void): () => void {
  return onLoopEvent(({ part }) => {
    const { type, data } = part as { type: string; data?: ApiNews };
    if (type === "api" && data?.kind === kind) listener(data as NewsOf<Kind>);
  });
}

export interface SocketOutgoing {
  readonly type: string;
  readonly data: string;
  readonly event: string;
}

export const collectionsApi = {
  list: (project: string) => loopCall<readonly Collection[]>("api.collections", { project }),
  suggestions: (project: string) => loopCall<Suggestions>("api.suggestions", { project }),
  open: (project: string, path: string) => loopCall<{ root: string }>("api.open", { project, path }),
  create: (project: string, name: string, parent: string) => loopCall<{ root: string }>("api.create", { project, name, parent }),
  close: (project: string, root: string) => loopCall("api.close", { project, root }),
  chooseEnvironment: (root: string, name: string | null) => loopCall("api.chooseEnvironment", { root, ...(name === null ? {} : { name }) }),
  createEnvironment: (root: string, name: string) => loopCall<{ path: string }>("api.createEnvironment", { root, name }),
  removeEnvironment: (root: string, path: string) => loopCall("api.removeEnvironment", { root, path }),
};

export const filesApi = {
  request: (root: string, path: string) => loopCall<Loaded<RequestDraft>>("api.request", { root, path }),
  saveRequest: (input: SaveInput<RequestDraft>) => loopCall<Saved<RequestDraft>>("api.saveRequest", { ...input }),
  scope: (root: string, path: string) => loopCall<Loaded<ScopeDraft>>("api.scope", { root, path }),
  saveScope: (input: SaveInput<ScopeDraft>) => loopCall<Saved<ScopeDraft>>("api.saveScope", { ...input }),
  environment: (root: string, path: string) => loopCall<Loaded<EnvironmentDraft>>("api.environment", { root, path }),
  saveEnvironment: (input: SaveInput<EnvironmentDraft>) => loopCall<Saved<EnvironmentDraft>>("api.saveEnvironment", { ...input }),
  createRequest: (root: string, dir: string, content: { type: string } | { draft: RequestDraft }) =>
    loopCall<{ path: string }>("api.createRequest", { root, dir, ...content }),
  createFolder: (root: string, dir: string) => loopCall<{ path: string }>("api.createFolder", { root, dir }),
  duplicate: (root: string, path: string) => loopCall<{ path: string }>("api.duplicate", { root, path }),
  /** To the trash. */
  remove: (root: string, path: string) => loopCall("api.remove", { root, path }),
  importCurl: (text: string) => loopCall<RequestDraft>("api.importCurl", { text }),
  variables: (root: string, path: string, variables: readonly Row[]) => loopCall<readonly Variable[]>("api.variables", { root, path, variables }),
};

export const sendApi = {
  send: (ref: RequestRef, runId: string) => loopCall<SendResult>("api.send", { ...ref, runId }),
  cancel: (runId: string) => loopCall("api.cancel", { runId }),
  copyAs: (ref: RequestRef, format: CopyFormat) => loopCall<{ text: string }>("api.copyAs", { ...ref, format }),
  /** Resolves once every request is done; `progress` news tells of each. */
  run: (input: { root: string; runId: string; paths: readonly string[]; stopOnFailure: boolean; delayMs: number }) => loopCall("api.run", input),
  openSocket: (ref: RequestRef, socketId: string) => loopCall("api.socketOpen", { ...ref, socketId }),
  sendMessage: (socketId: string, message: SocketOutgoing) => loopCall("api.socketSend", { socketId, message }),
  closeSocket: (socketId: string) => loopCall("api.socketClose", { socketId }),
};

export const mockApi = {
  start: (root: string) => loopCall<MockState>("api.mockStart", { root }),
  stop: (root: string) => loopCall<MockState>("api.mockStop", { root }),
  configure: (root: string, settings: MockSettings) => loopCall<MockState>("api.mockConfigure", { root, settings }),
  activity: (root: string) => loopCall<{ log: readonly MockLogEntry[]; clients: readonly MockClient[] }>("api.mockActivity", { root }),
  clear: (root: string) => loopCall("api.mockClear", { root }),
  broadcast: (root: string, type: string, data: string) => loopCall<{ clients: number }>("api.mockBroadcast", { root, type, data }),
};

export const historyApi = {
  list: (project: string, search: string) => loopCall<readonly HistoryEntry[]>("api.history", { project, ...(search ? { search } : {}) }),
  entry: (id: string) => loopCall<HistoryDetail | null>("api.historyEntry", { id }),
  resend: (id: string, runId: string) => loopCall<SendResult>("api.historyResend", { id, runId }),
  remove: (id: string) => loopCall("api.historyRemove", { id }),
  clear: (project: string) => loopCall("api.historyClear", { project }),
};
