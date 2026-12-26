/**
 * The single seam between this UI and loop.
 *
 * Everything the app knows about loop goes through `loopCall` — one JSON-RPC
 * request/response — and `onLoopEvent` — loop's `session.event` notifications.
 * Nothing above this file speaks WebSocket, and nothing below it knows what a
 * thread or a project is.
 *
 * Two shells run the same UI:
 *
 *   - `loop serve`: one WebSocket to the server.
 *   - Electron: one `loop rpc` child, spoken to over the preload bridge.
 *
 * In both, `cwd` rides as a call parameter rather than selecting a backend:
 * loop's sessions carry their own cwd, so a single agent process serves every
 * project (see apps/desktop/src/loopProcess.ts).
 *
 * The Electron bridge is injected on `window.loop` by the preload script; when
 * it is absent we are in a browser and take the socket path.
 */
export type {
  WorkspaceEntry,
  BrowseEntry,
  ReadWorkspaceFileResult,
  ReadWorkspaceAssetResult,
  WriteWorkspaceFileResult,
  ContentSearchRequest,
  ContentSearchReply,
  ProjectScriptInfo,
  ProjectConfigReply,
  LoopFilesystemBridge,
} from "./transport/filesystemBridge";
export type { TerminalSnapshot, TerminalOutput, LoopPtyBridge } from "./transport/terminalBridge";
export type { SandboxLanguage, SandboxEvent, LoopSandboxBridge } from "./transport/sandboxBridge";
export type {
  GitRef,
  GitStatus,
  GitStatusCode,
  GitConflictKind,
  GitFileChange,
  GitDiffPreviewSource,
  GitStackedAction,
  GitActionPhase,
  GitActionProgressMessage,
  GitStackedActionOutcome,
  LoopGitBridge,
  GitDiscovery,
} from "./transport/gitBridge";
export type { LoopShellBridge } from "./transport/shellBridge";
export type { RepositoryInfo, LoopSourceControlBridge } from "./transport/sourceControlBridge";
export { type LoopEvent, LoopTransportError, type LoopHost } from "./transport/host";
export {
  type LoopWindowBridge,
  type LoopMachinesBridge,
  type PetSettings,
  isDesktopShell,
  loopMachines,
  loopOnboarding,
  loopPet,
  loopSandbox,
  loopWindow,
} from "./transport/desktopBridge";
export { createSocketHost } from "./transport/socketHost";
export {
  defaultLoopHost,
  loopCall,
  onLoopEvent,
  onLoopConnectionChange,
  loopFilesystem,
  loopPty,
} from "./transport/defaultHost";
export { showHost } from "./transport/route";
