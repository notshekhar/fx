/**
 * Everything the workspace host answers.
 *
 * These are the capabilities the shell provides and the agents do not — git,
 * terminals and the filesystem — and until now they ran in the main process,
 * beside the agents' connections. That was the problem: `uv_spawn` blocks the
 * thread it is called on, so a diff fanning out across a workspace, or a shell
 * pumping a build log, stalled the agent turn sharing that thread. None of these modules
 * imports `electron`, which is what makes moving them a relocation rather than
 * a rewrite.
 *
 * Split from `host.ts` because a table of functions can be driven by a test,
 * a `parentPort` cannot.
 *
 * **Each entry returns exactly what its `ipcMain` handler used to return**,
 * envelopes included. The renderer's contract is unchanged by this move, and
 * the surest way to keep it that way is for the values to be identical rather
 * than merely equivalent.
 */
import { discoverSourceControl } from "./discovery";
import { diffPreview as gitDiffPreview, init as gitInit, listRefs, status as gitStatus } from "./git";
import { conflictStages, fileAtRevision, discardChanges, stageContent, stageFiles, unstageFiles } from "./staging";
import {
    runStackedAction as gitRunStackedAction,
    type GitStackedAction,
    type GitStackedActionResult,
} from "./gitActions";
import { HOST_CHANNELS } from "./channels";
import { GitWatchers } from "./gitWatch";
import { launch, revealCommand, whichCommands } from "./launcher";
import { cloneRepository, lookupRepository, publishRepository } from "./sourceControl";
import { cancelGithubLogin, githubLoginStatus, loginGithubWithToken, startGithubLogin } from "./githubAuth";
import {
    listPullRequests,
    pullRequestConversation,
    pullRequestDetail,
    pullRequestDiff,
    runPullRequestAction,
    type PullRequestAction,
} from "./pullRequests";
import { searchContents, type ContentSearchInput } from "./contentSearch";
import { readProjectConfig } from "./projectConfig";
import { ScriptSandbox, type SandboxRunInput, type SandboxRuntime } from "./sandbox";
import { TerminalManager, type OpenTerminalInput, type PtySpawner } from "./terminals";
import {
    browseFilesystem,
    createDirectory,
    listWorkspaceEntries,
    readWorkspaceAsset,
    readWorkspaceFile,
    writeWorkspaceFile,
} from "./workspaceFiles";

export type HostHandler = (params: Record<string, unknown>) => unknown;

export interface HostServices {
    /** Emit to a renderer channel, via main. */
    readonly notify: (channel: string, payload: unknown) => void;
    /**
     * Start a shell on a pseudo-terminal. Injected because node-pty only works
     * under Electron's Node — its callbacks never fire under Bun, where the
     * tests run against a fake.
     */
    readonly spawnPty: PtySpawner;
    /** What runs a Script Sandbox snippet: oren's own binary as Node, in the app. */
    readonly sandboxRuntime: SandboxRuntime;
}

/** Failure as a value, exactly as main's `ipcResult` did. */
async function envelope<T>(work: () => Promise<T>) {
    try {
        return { ok: true as const, value: await work() };
    } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
    }
}

export interface HostTable {
    readonly handlers: Record<string, HostHandler>;
    /** Killed when the window goes away; see `closeAll`. */
    readonly terminals: TerminalManager;
    /** Closed with the host; see `git.watch`. */
    readonly gitWatchers: GitWatchers;
    /** Its runs are killed with the host. */
    readonly sandbox: ScriptSandbox;
}

export function createHostHandlers(services: HostServices): HostTable {
    const terminals = new TerminalManager(services.spawnPty);
    terminals.on("output", (event) => services.notify(HOST_CHANNELS.terminal, event));
    const sandbox = new ScriptSandbox(services.sandboxRuntime, (event) =>
        services.notify(HOST_CHANNELS.sandbox, event),
    );
    const gitWatchers = new GitWatchers({
        onChange: (cwd) => services.notify(HOST_CHANNELS.gitChanged, { cwd }),
    });

    const handlers: Record<string, HostHandler> = {
        // ─── the filesystem ───────────────────────────────────────────────────
        "fs.list": (p) => listWorkspaceEntries(p["cwd"] as string),
        "fs.read": (p) => readWorkspaceFile(p["cwd"] as string, p["relativePath"] as string),
        "fs.write": (p) => writeWorkspaceFile(p["cwd"] as string, p["relativePath"] as string, p["contents"] as string),
        "fs.readAsset": (p) => readWorkspaceAsset(p["absolutePath"] as string),
        "fs.browse": (p) => browseFilesystem(p["partialPath"] as string, p["cwd"] as string | undefined, p["withFiles"] === true),
        "fs.createDirectory": (p) => createDirectory(p["path"] as string),
        /** The project's `oren.json` actions, for the header's Run menu. */
        "fs.projectConfig": (p) => readProjectConfig(p["cwd"] as string),
        "fs.searchContents": (p) => envelope(() => searchContents(p as unknown as ContentSearchInput)),

        // ─── git, read-only ───────────────────────────────────────────────────
        "git.discover": () => discoverSourceControl(),
        "git.refs": (p) => listRefs(p["cwd"] as string),
        "git.status": (p) => gitStatus(p["cwd"] as string),
        "git.init": (p) => gitInit(p["cwd"] as string),
        /**
         * Push instead of poll: `loop:gitChanged { cwd }` fires once per settled
         * burst of changes, and the panel re-reads status then. Renewed by the
         * client every minute (see gitWatch.ts on leases); `native: false` means
         * the platform refused a watcher and the client should keep polling.
         */
        "git.watch": (p) => gitWatchers.watch(p["cwd"] as string, p["id"] as string),
        "git.unwatch": (p) => {
            gitWatchers.unwatch(p["id"] as string);
        },
        /**
         * The index writes. Each returns the fresh status rather than nothing, so
         * the panel repaints from what git actually did instead of predicting it —
         * staging one file can change another's state (a rename is two paths), and
         * a guess that disagrees with the repository is worse than a round trip.
         */
        "git.stage": async (p) => {
            await stageFiles(p["cwd"] as string, p["paths"] as string[]);
            return gitStatus(p["cwd"] as string);
        },
        "git.unstage": async (p) => {
            await unstageFiles(p["cwd"] as string, p["paths"] as string[]);
            return gitStatus(p["cwd"] as string);
        },
        "git.discard": async (p) => {
            await discardChanges(p["cwd"] as string, {
                tracked: (p["tracked"] as string[] | undefined) ?? [],
                untracked: (p["untracked"] as string[] | undefined) ?? [],
            });
            return gitStatus(p["cwd"] as string);
        },
        /** Partial staging: the caller computed the content; see staging.ts. */
        "git.stageContent": async (p) => {
            await stageContent(p["cwd"] as string, p["path"] as string, p["content"] as string);
            return gitStatus(p["cwd"] as string);
        },
        "git.fileAtRevision": (p) =>
            fileAtRevision(p["cwd"] as string, p["revision"] as "HEAD" | "index", p["path"] as string),
        "git.conflictStages": (p) => conflictStages(p["cwd"] as string, p["path"] as string),
        "git.diffPreview": (p) =>
            gitDiffPreview(p["cwd"] as string, {
                ...(p["baseRef"] === undefined ? {} : { baseRef: p["baseRef"] as string }),
                ...(p["ignoreWhitespace"] === undefined ? {} : { ignoreWhitespace: p["ignoreWhitespace"] as boolean }),
                ...(p["contextLines"] === undefined ? {} : { contextLines: p["contextLines"] as number }),
            }),

        /**
         * Commit / push / open a PR.
         *
         * Progress goes out as a notification rather than in the reply, because the
         * point of it is to arrive *during* the action — a pre-commit hook running
         * a test suite has two minutes of output the toast should be showing.
         *
         * The commit message is the one thing here the host cannot produce: loop
         * owns the models and core lives in main, so it asks. A message it cannot
         * get back is handled by the runner's own fallback subject.
         */
        "git.runStackedAction": (
            p,
        ): Promise<{ ok: true; value: GitStackedActionResult } | { ok: false; error: string }> => {
            const stamp = { actionId: p["actionId"], cwd: p["cwd"], action: p["action"] };
            return envelope(() =>
                gitRunStackedAction(
                    p["cwd"] as string,
                    {
                        action: p["action"] as GitStackedAction,
                        commitMessage: p["commitMessage"] as string | undefined,
                        featureBranch: p["featureBranch"] as boolean | undefined,
                        filePaths: p["filePaths"] as string[] | undefined,
                    },
                    {
                        emit: (progress) => services.notify(HOST_CHANNELS.gitAction, { ...stamp, ...progress }),
                    },
                ),
            );
        },

        // ─── GitHub, through the gh CLI ───────────────────────────────────────
        "sc.lookup": (p) => envelope(() => lookupRepository(p["repository"] as string)),
        // ─── pull requests, read through `gh` (pullRequests.ts) ───────────────
        "pr.list": (p) =>
            envelope(() =>
                listPullRequests({
                    cwd: p["cwd"] as string,
                    ...(p["state"] ? { state: p["state"] as never } : {}),
                    ...(p["involvement"] ? { involvement: p["involvement"] as never } : {}),
                    ...(typeof p["limit"] === "number" ? { limit: p["limit"] } : {}),
                }),
            ),
        "pr.detail": (p) => envelope(() => pullRequestDetail({ cwd: p["cwd"] as string, number: Number(p["number"]) })),
        "pr.diff": (p) => envelope(() => pullRequestDiff({ cwd: p["cwd"] as string, number: Number(p["number"]) })),
        "pr.conversation": (p) =>
            envelope(() => pullRequestConversation({ cwd: p["cwd"] as string, number: Number(p["number"]) })),
        "pr.action": (p) =>
            envelope(() =>
                runPullRequestAction({
                    cwd: p["cwd"] as string,
                    number: Number(p["number"]),
                    action: p["action"] as PullRequestAction,
                }),
            ),
        // ─── signing `gh` in from a client (githubAuth.ts) ────────────────────
        "gh.loginStart": () => envelope(() => startGithubLogin()),
        "gh.loginStatus": (p) => envelope(() => githubLoginStatus(p["id"] as string)),
        "gh.loginCancel": (p) => envelope(async () => cancelGithubLogin(p["id"] as string)),
        "gh.loginToken": (p) => envelope(() => loginGithubWithToken(p["token"] as string)),
        "sc.clone": (p) => envelope(() => cloneRepository(p as unknown as Parameters<typeof cloneRepository>[0])),
        "sc.publish": (p) => envelope(() => publishRepository(p as unknown as Parameters<typeof publishRepository>[0])),

        // ─── launching an editor, or the OS file manager ──────────────────────
        "shell.which": (p) => whichCommands(p["commands"] as string[]),
        "shell.launch": async (p) => {
            // A null command means the OS file manager — the one "editor" that is not
            // a binary the user installed.
            const reveal = revealCommand();
            const requested = p["command"] as string | null;
            const command = requested ?? reveal.command;
            const args = requested ? (p["args"] as string[]) : [...reveal.args, p["target"] as string];
            try {
                await launch(command, args);
                return { ok: true as const };
            } catch (error) {
                return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
            }
        },

        // ─── PTYs ─────────────────────────────────────────────────────────────
        "pty.open": (p) => terminals.open(p as unknown as OpenTerminalInput),
        "pty.restart": (p) => terminals.restart(p as unknown as OpenTerminalInput),
        "pty.snapshot": (p) => terminals.snapshot(p["threadId"] as string, p["terminalId"] as string),
        "pty.list": () => terminals.list(),
        "pty.write": (p) => {
            terminals.write(p["threadId"] as string, p["terminalId"] as string, p["data"] as string);
        },
        "pty.resize": (p) => {
            terminals.resize(
                p["threadId"] as string,
                p["terminalId"] as string,
                p["cols"] as number,
                p["rows"] as number,
            );
        },
        "pty.clear": (p) => {
            terminals.clear(p["threadId"] as string, p["terminalId"] as string);
        },
        "pty.close": (p) => {
            terminals.close(p["threadId"] as string, p["terminalId"] as string | undefined);
        },
        /** The window went away; nothing should outlive it. */
        "pty.closeAll": () => {
            terminals.closeAll();
        },

        // ─── Script Sandbox ───────────────────────────────────────────────────
        "sandbox.run": (p) => sandbox.run(p as unknown as SandboxRunInput),
        "sandbox.kill": (p) => {
            sandbox.kill(p["runId"] as string);
        },
    };

    return { handlers, terminals, gitWatchers, sandbox };
}
