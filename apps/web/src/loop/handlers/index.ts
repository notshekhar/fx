/**
 * Every RPC the vendored UI can make, answered from loop.
 *
 * `WsRpcGroup.toLayer` demands a handler for every RPC, so a method that has
 * not been ported is a **compile error, not a runtime mystery** — this file is
 * the checklist for the port.
 *
 * Three shapes of answer, and the difference matters:
 *
 *   - implemented — resolves against loop's own JSON-RPC.
 *   - `idle` — a `subscribe*` stream the UI opens as soon as the environment
 *     connects. Failing one tears the connection down before anything renders,
 *     so an unported subscription must idle rather than fail.
 *   - `fail`/`failStream` — a request the user had to trigger. Failing loudly
 *     is right: the feature is visibly unavailable instead of silently dead.
 *
 * `EnvironmentAuthorizationError` is in every RPC's error union, which makes it
 * the one failure shape usable from any handler without widening a contract.
 */
import {
  AuthOrchestrationReadScope,
  EnvironmentAuthorizationError,
  OrchestrationDispatchCommandError,
  WsRpcGroup,
} from "@loop/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import type { LoopHost } from "../transport.ts";
import { createAssetUrl } from "./assets.ts";
import { dispatchCommand } from "./dispatch.ts";
import { registerEnvironmentHost } from "./sessionPaging.ts";
import { formatError } from "./formatError.ts";
import { browse, listEntries, readFile, searchContents, searchEntries, writeFile } from "./files.ts";
import { openInEditor } from "./editors.ts";
import { cloneRepository, lookupRepository, publishRepository } from "./sourceControl.ts";
import {
  githubLoginCancel,
  githubLoginStart,
  githubLoginStatus,
  githubLoginWithToken,
  listPullRequests,
  pullRequestAction,
  pullRequestConversation,
  pullRequestDetail,
  pullRequestDiff,
} from "./pullRequests.ts";
import {
  diffPreview,
  discoverSourceControl,
  initRepo,
  listRefs,
  refreshStatus,
  runStackedAction,
  statusStream,
} from "./git.ts";
import {
  buildServerConfig,
  serverConfigFingerprint,
  type BuildServerConfigOptions,
} from "./serverConfig.ts";
import {
  closePreview,
  listPreviews,
  navigatePreview,
  openPreview,
  previewEventStream,
  reportPreviewStatus,
  resizePreview,
} from "./preview.ts";
import { loadKeybindings, removeKeybinding, upsertKeybinding } from "./keybindings.ts";
import { searchThreads } from "./search.ts";
import {
  createRef,
  createWorktree,
  getFullThreadDiff,
  getTurnDiff,
  preparePullRequestThread,
  pullRef,
  removeWorktree,
  resolvePullRequest,
  switchRef,
} from "./worktrees.ts";
import { buildShellSnapshot, shellStream } from "./shell.ts";
import { threadStream } from "./thread.ts";
import { subscribeLiveTurns } from "./liveTurn.ts";
import {
  attachTerminal,
  clearTerminal,
  closeTerminal,
  openTerminal,
  resizeTerminal,
  restartTerminal,
  terminalEventStream,
  writeTerminal,
} from "./terminal.ts";

const notPorted = (method: string) =>
  new EnvironmentAuthorizationError({
    message: `${method} is not supported by oren`,
    requiredScope: AuthOrchestrationReadScope,
  });

const fail = (method: string) => Effect.fail(notPorted(method));
const failStream = (method: string) => Stream.fail(notPorted(method));

/**
 * How often the environment is re-read.
 *
 * Two `catalog.list` + `auth.status` + `server.info` round trips a minute over
 * a local pipe is nothing, and it is the only way a provider authenticated in
 * the terminal shows up here without a relaunch.
 */
const SERVER_CONFIG_POLL = "30 seconds";
/** A subscription that stays open and never emits. */
const idle = () => Stream.never;

export interface HandlerOptions extends BuildServerConfigOptions {
  /** The machine these handlers answer for. Required here, unlike the config
   * options, so a new shell cannot quietly fall back to the page's own host. */
  readonly host: LoopHost;
}

/** A shortcut changed in any window, sent alone: reading the whole config again can wait on an agent. */
const keybindingUpdates = (host: LoopHost) =>
  Stream.callback<void>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        host.onEvent((event) => {
          if ((event.part as { type?: unknown } | undefined)?.type === "keybindings") Queue.offerUnsafe(queue, undefined);
        }),
      ),
      (unsubscribe) => Effect.sync(unsubscribe),
    ).pipe(Effect.andThen(Effect.never)),
  ).pipe(
    Stream.mapEffect(() => Effect.promise(() => loadKeybindings(host))),
    Stream.map((keybindings) => ({
      version: 1 as const,
      type: "keybindingsUpdated" as const,
      payload: { keybindings, issues: [] },
    })),
  );

/** How long a liveness probe waits for the host before calling it gone. */
const PROBE_TIMEOUT_MS = 5_000;

export const makeHandlers = (options: HandlerOptions) => {
  const { host } = options;
  // Turn events from this host feed the live turns before any thread asks.
  subscribeLiveTurns(host);
  // The UI asks for more sessions by environment; the shell pages by host.
  registerEnvironmentHost(options.environmentId, host.id);
  return WsRpcGroup.toLayer({
    // A real round trip to the host. It used to answer `{}` from right here,
    // so the phone's short-resume check never touched the socket: a host that
    // had died stayed "Connected" and every send hung. Failing it hands the
    // connection to the reconnect path.
    "server.probe": () =>
      Effect.tryPromise({
        try: () =>
          new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("timed out")), PROBE_TIMEOUT_MS);
            host.call("server.info").then(
              () => {
                clearTimeout(timer);
                resolve();
              },
              (error: unknown) => {
                clearTimeout(timer);
                reject(error);
              },
            );
          }),
        catch: () =>
          new EnvironmentAuthorizationError({
            message: "the oren host did not answer",
            requiredScope: AuthOrchestrationReadScope,
          }),
      }).pipe(Effect.as({})),

    "server.getConfig": () =>
      buildServerConfig(options).pipe(
        Effect.mapError(
          () =>
            new EnvironmentAuthorizationError({
              message: "oren could not describe this environment",
              requiredScope: AuthOrchestrationReadScope,
            }),
        ),
      ),

    // A snapshot, then a fresh one whenever loop's own answer changes.
    //
    // This used to emit once and hold the stream open forever, which froze the
    // provider list at connect time: authenticating a provider in loop, or a
    // catalog change, never reached the app until it was relaunched — the
    // "providers are the old ones" report. loop has no notification for auth
    // or catalog changes, so it is polled, and only a real difference is
    // emitted (see serverConfigFingerprint) to keep every atom hanging off the
    // config from churning every few seconds.
    subscribeServerConfig: () => {
      const snapshot = buildServerConfig(options).pipe(
        Effect.map((config) => ({ version: 1 as const, type: "snapshot" as const, config })),
        Effect.mapError(
          () =>
            new EnvironmentAuthorizationError({
              message: "oren could not describe this environment",
              requiredScope: AuthOrchestrationReadScope,
            }),
        ),
      );
      let lastFingerprint: string | null = null;
      // An agent added, removed or switched off in Settings → Agents changes
      // the model list now, not at the next poll. So does a machine coming
      // back: what it answered while away was its last known list.
      const agentChanges = Stream.callback<void>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() => [
            host.onEvent((event) => {
              if ((event.part as { type?: unknown } | undefined)?.type === "agents") Queue.offerUnsafe(queue, undefined);
            }),
            host.onConnectionChange((state) => {
              if (state === "open") Queue.offerUnsafe(queue, undefined);
            }),
          ]),
          (unsubscribes) => Effect.sync(() => unsubscribes.forEach((unsubscribe) => unsubscribe())),
        ).pipe(Effect.andThen(Effect.never)),
      ).pipe(Stream.debounce("300 millis"));
      const updates = Stream.merge(Stream.tick(SERVER_CONFIG_POLL), agentChanges).pipe(
        // Drop the failure: a poll that cannot reach loop must not tear down a
        // subscription the whole UI hangs off.
        Stream.mapEffect(() => buildServerConfig(options).pipe(Effect.option)),
        Stream.flatMap((config) =>
          Option.match(config, {
            onNone: () => Stream.empty,
            onSome: (value) => {
              const fingerprint = serverConfigFingerprint(value);
              if (fingerprint === lastFingerprint) return Stream.empty;
              lastFingerprint = fingerprint;
              return Stream.succeed({
                version: 1 as const,
                type: "snapshot" as const,
                config: value,
              });
            },
          }),
        ),
      );
      return Stream.fromEffect(
        snapshot.pipe(
          Effect.tap((item) =>
            Effect.sync(() => {
              lastFingerprint = serverConfigFingerprint(item.config);
            }),
          ),
        ),
      ).pipe(Stream.concat(Stream.merge(updates, keybindingUpdates(host))));
    },

    "server.upsertKeybinding": (input) => upsertKeybinding(input, host),
    "server.removeKeybinding": (input) => removeKeybinding(input, host),
    // Re-read loop rather than probe anything. Upstream's version of this
    // shelled out to each agent CLI to check it was installed; loop's
    // providers are HTTP endpoints it either has credentials for or does not,
    // so the honest refresh is to ask loop again — which the subscription
    // above then picks up on its next fingerprint comparison.
    "server.refreshProviders": () =>
      buildServerConfig(options).pipe(
        Effect.map((config) => ({ providers: config.providers })),
        Effect.mapError(
          () =>
            new EnvironmentAuthorizationError({
              message: "oren could not list its providers",
              requiredScope: AuthOrchestrationReadScope,
            }),
        ),
      ),
  // Updating a provider means updating its CLI binary, which loop has none of
  // — its providers are endpoints, and loop updates itself.
  "server.updateProvider": () => fail("server.updateProvider"),
  "server.updateServer": () => fail("server.updateServer"),
  "server.updateServerWithProgress": () => failStream("server.updateServerWithProgress"),
  "server.getSettings": () => fail("server.getSettings"),
  "server.updateSettings": () => fail("server.updateSettings"),
  "server.discoverSourceControl": () => discoverSourceControl(host),
  // loop's per-session cost/context report and thread teams; oren runs external
  // agents and has neither.
  "session.insights": () => fail("session.insights"),
  subscribeTeam: idle,
  "team.stop": () => fail("team.stop"),
  "team.setting.get": () => fail("team.setting.get"),
  "team.setting.set": () => fail("team.setting.set"),
  "cloud.getRelayClientStatus": () => fail("cloud.getRelayClientStatus"),
  "cloud.installRelayClient": () => failStream("cloud.installRelayClient"),
  "server.reportClientActivity": () => fail("server.reportClientActivity"),
  "server.reportHostPowerState": () => fail("server.reportHostPowerState"),
  "server.getBackgroundPolicy": () => fail("server.getBackgroundPolicy"),
  "sourceControl.lookupRepository": (input) => lookupRepository(input, host),
  "loopPullRequests.list": (input) => listPullRequests(input, host),
  "loopPullRequests.detail": (input) => pullRequestDetail(input, host),
  "loopPullRequests.diff": (input) => pullRequestDiff(input, host),
  "loopPullRequests.conversation": (input) => pullRequestConversation(input, host),
  "loopPullRequests.action": (input) => pullRequestAction(input, host),
  "loopGithub.loginStart": () => githubLoginStart(host),
  "loopGithub.loginStatus": (input) => githubLoginStatus(input, host),
  "loopGithub.loginCancel": (input) => githubLoginCancel(input, host),
  "loopGithub.loginWithToken": (input) => githubLoginWithToken(input, host),
  "sourceControl.cloneRepository": (input) => cloneRepository(input, host),
  "sourceControl.publishRepository": (input) => publishRepository(input, host),
    "projects.searchEntries": (input) => searchEntries(input, host),
    "projects.searchContents": (input) => searchContents(input, host),
    "projects.listEntries": (input) => listEntries(input.cwd, host),
    "projects.readFile": (input) => readFile(input, host),
    "projects.writeFile": (input) => writeFile(input, host),
  "shell.openInEditor": (input) => openInEditor(input, host),
    "filesystem.browse": (input) => browse(input, host),
    "assets.createUrl": (input) => createAssetUrl(input, host),
    "subscribeVcsStatus": (input) => statusStream(input.cwd, host),
    "vcs.pull": (input) => pullRef(input, host),
    "vcs.refreshStatus": (input) => refreshStatus(input, host),
  "git.runStackedAction": (input) => runStackedAction(input, host),
    "git.resolvePullRequest": (input) => resolvePullRequest(input, host),
    "git.preparePullRequestThread": (input) => preparePullRequestThread(input, host),
    "vcs.listRefs": (input) => listRefs(input, host),
    "vcs.createWorktree": (input) => createWorktree(input, host),
    "vcs.removeWorktree": (input) => removeWorktree(input, host),
    "vcs.createRef": (input) => createRef(input, host),
    "vcs.switchRef": (input) => switchRef(input, host),
    "vcs.init": (input) => initRepo(input, host),
    "review.getDiffPreview": (input) => diffPreview(input, host),
    "terminal.open": (input) => openTerminal(input, host),
    "terminal.attach": (input) => attachTerminal(input, host),
    "terminal.write": (input) => writeTerminal(input, host),
    "terminal.resize": (input) => resizeTerminal(input, host),
    "terminal.clear": (input) => clearTerminal(input, host),
    "terminal.restart": (input) => restartTerminal(input, host),
    "terminal.close": (input) => closeTerminal(input, host),
    // The browser panel's tabs. Pure per-window UI state — see preview.ts for
    // why this is served here rather than from loop.
    "preview.open": (input) => openPreview(input),
    "preview.navigate": (input) => navigatePreview(input),
    "preview.resize": (input) => resizePreview(input),
    // Refresh is the webview's own job; the tab state does not change, so
    // acknowledging is the honest answer rather than failing the call.
    "preview.refresh": () => Effect.succeed(undefined),
    "preview.close": (input) => closePreview(input),
    "preview.list": () => listPreviews(),
    "preview.reportStatus": (input) => reportPreviewStatus(input),
  "previewAutomation.connect": () => failStream("previewAutomation.connect"),
  "previewAutomation.respond": () => fail("previewAutomation.respond"),
  "previewAutomation.focusHost": () => fail("previewAutomation.focusHost"),
    "subscribePreviewEvents": () => previewEventStream(),
  "subscribeDiscoveredLocalServers": idle,
    // The reason travels in the message, not only in `cause`: the toast that
    // reports this shows the message alone, so a failed "add project" read
    // "loop could not run project.create" and the actual sentence — which
    // folder, and what was wrong with it — was thrown away.
    "orchestration.dispatchCommand": (command) =>
      dispatchCommand(command, host).pipe(
        Effect.catchCause((cause) =>
          Effect.fail(
            new OrchestrationDispatchCommandError({
              message: `oren could not run ${command.type}: ${formatError(Cause.squash(cause))}`,
              cause,
            }),
          ),
        ),
      ),
    "orchestration.getTurnDiff": (input) => getTurnDiff(input, host),
    "orchestration.getFullThreadDiff": (input) => getFullThreadDiff(input, host),
    // Titles and opening messages, out of the shell's own `session.list`.
    // loop has no search index, and reading every transcript to build one
    // would cost a round trip per session before the first result appeared.
    "orchestration.searchThreads": (input) => searchThreads(input, host),
    // The same snapshot, asked for the other side of the archive. The
    // Archive settings panel reads this; the sidebar reads the working set.
    "orchestration.getArchivedShellSnapshot": () =>
      buildShellSnapshot(true, host).pipe(
        Effect.mapError(
          () =>
            new EnvironmentAuthorizationError({
              message: "oren could not list its archived sessions",
              requiredScope: AuthOrchestrationReadScope,
            }),
        ),
      ),
    // Projects and threads, derived from loop's sessions: the snapshot, the
    // completion marker the client waits on, then a fresh snapshot whenever a
    // turn moves. That refresh is not cosmetic — a draft only becomes a real
    // thread once the shell reports it, so without it the composer would sit
    // on "Working" while the turn completed underneath.
    "orchestration.subscribeShell": () => shellStream(host),
    // A snapshot now, then a fresh one whenever the live turn moves. loop's
    // event vocabulary (text-delta, tool-call, reasoning) does not line up
    // one-for-one with the contract's command-echo events, so re-deriving the
    // whole thread is both simpler and impossible to get subtly out of sync.
    // The rebuild is coalesced, or a fast model would rebuild per token.
    "orchestration.subscribeThread": (input) => threadStream(input.threadId, host),
    "subscribeTerminalEvents": () => terminalEventStream(host),
  "subscribeTerminalMetadata": idle,
  "subscribeServerLifecycle": idle,
  "subscribeAuthAccess": idle,
  "subscribeBackgroundPolicy": idle,
  });
};
