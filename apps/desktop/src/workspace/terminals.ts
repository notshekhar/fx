/**
 * Real PTYs for the terminal panel. Vendored from loop core
 * (packages/core/src/workspace/terminals.ts); the renderer's terminal is
 * loop's, so every shape here — snapshots, output events — is loop's exactly.
 *
 * Terminal ids are chosen by the renderer and sent explicitly — the contract is
 * emphatic that there is no server-side allocation — so this is a plain map
 * keyed by `threadId:terminalId`, and reopening an id that already exists
 * attaches to the running process instead of starting a second one.
 */
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { homedir } from "node:os";

import { paneEnv, paneShell } from "./terminalShell";

/** Enough scrollback to restore a useful screen on reattach, bounded. */
const MAX_HISTORY_CHARS = 256 * 1024;

/**
 * How far scrollback is allowed to overshoot the cap before it is compacted.
 *
 * See `appendHistory` — the slack is what makes trimming amortized rather than
 * per-chunk.
 */
const HISTORY_COMPACT_AT = MAX_HISTORY_CHARS * 2;

/**
 * Scrollback, held as the chunks that produced it.
 *
 * A plain string rebuilt per chunk allocates two ~256KB strings per chunk, and
 * a build or an install emits thousands of small chunks a second — hundreds of
 * MB/s of garbage per terminal, for a buffer only read on reattach.
 *
 * Appending to an array costs a push. The trim cannot run per chunk either:
 * `shift()` over the tens of thousands of small chunks that fit in the cap is
 * its own O(n) move. So the buffer overshoots to HISTORY_COMPACT_AT and
 * collapses in one pass — O(buffer), paid once per MAX_HISTORY_CHARS written,
 * so constant per chunk, amortized.
 */
interface HistoryBuffer {
    chunks: string[];
    /** Total characters across `chunks`, maintained incrementally. */
    length: number;
}

function emptyHistory(): HistoryBuffer {
    return { chunks: [], length: 0 };
}

function appendHistory(buffer: HistoryBuffer, data: string): void {
    buffer.chunks.push(data);
    buffer.length += data.length;
    if (buffer.length <= HISTORY_COMPACT_AT) return;
    collapseHistory(buffer);
}

/** Join to a single chunk and drop everything past the cap. */
function collapseHistory(buffer: HistoryBuffer): string {
    const joined = buffer.chunks.join("").slice(-MAX_HISTORY_CHARS);
    buffer.chunks = joined === "" ? [] : [joined];
    buffer.length = joined.length;
    return joined;
}

/**
 * Scrollback as one string, never longer than the cap. Collapses in place, so
 * repeated snapshots of a terminal that has since gone quiet re-join nothing.
 */
function readHistory(buffer: HistoryBuffer): string {
    if (buffer.chunks.length === 1) return buffer.chunks[0]!;
    return collapseHistory(buffer);
}

/**
 * How long `open` waits for the renderer to report the pane's real size before
 * starting the shell anyway.
 *
 * The renderer can only measure its surface once it has mounted, and a shell
 * inherits `COLUMNS` from the PTY it is born into — so starting one before the
 * size is known bakes in the wrong width (see `#start`). Generous enough for a
 * mount, short enough that a pane which never reports a size still gets a
 * working terminal.
 */
const SPAWN_SIZE_GRACE_MS = 750;
const DEFAULT_COLS = 80;
const DEFAULT_ROWS = 24;

type SessionStatus = "starting" | "running" | "exited" | "error";

export interface TerminalSnapshot {
    readonly threadId: string;
    readonly terminalId: string;
    readonly cwd: string;
    readonly worktreePath: string | null;
    /** Mirrors the contract's TerminalSessionStatus, which has no "closed". */
    readonly status: SessionStatus;
    readonly pid: number | null;
    readonly history: string;
    readonly exitCode: number | null;
    readonly exitSignal: number | null;
    readonly label: string;
    readonly updatedAt: string;
    /**
     * How many output chunks this shell has produced, as of this snapshot.
     *
     * The boundary marker between `history` and live output. A client subscribes
     * before it asks for a snapshot — or the prompt written during the round trip
     * is lost — so the chunks it buffers meanwhile straddle the snapshot: the ones
     * taken before `history` was captured are already inside it, and painting
     * them again would double the prompt. The count says which is which, with no
     * reliance on two IPC channels arriving in order.
     */
    readonly sequence: number;
}

export interface TerminalOutput {
    readonly threadId: string;
    readonly terminalId: string;
    readonly type: "output" | "exited" | "closed" | "started";
    readonly data?: string;
    readonly exitCode?: number | null;
    readonly exitSignal?: number | null;
    /** On `output`: this chunk's position in the stream. See TerminalSnapshot. */
    readonly sequence?: number;
    /**
     * Present on `started`: the shell that has just been spawned.
     *
     * The renderer caches one attach stream per terminal id for minutes after its
     * last subscriber leaves, so a terminal reopened under a reused id wakes up
     * holding the DEAD session's scrollback. Announcing the spawn lets that stream
     * replace its buffer instead of appending a second prompt below the ghost of
     * the first.
     */
    readonly snapshot?: TerminalSnapshot;
}

type TerminalEvent = Omit<TerminalOutput, "threadId" | "terminalId">;

/**
 * Just enough of `pty.IPty` for this module, so a test can supply its own.
 *
 * node-pty spawns under Bun but never fires `onData`/`onExit` there — the
 * callbacks only run in Electron's Node. A test that drove a real shell would
 * assert on events that never arrive and pass vacuously, so the spawn is
 * injectable and the lifecycle is tested against a fake.
 */
export interface PtyProcess {
    readonly pid: number;
    onData(listener: (data: string) => void): void;
    onExit(listener: (event: { exitCode: number; signal?: number | undefined }) => void): void;
    write(data: string): void;
    resize(cols: number, rows: number): void;
    kill(): void;
}

export type PtySpawner = (input: {
    readonly shell: string;
    /** `-l` on macOS, so the login files that build PATH actually run. */
    readonly args: readonly string[];
    readonly cwd: string;
    readonly cols: number;
    readonly rows: number;
    readonly env: Record<string, string>;
}) => PtyProcess;

export interface OpenTerminalInput {
    threadId: string;
    terminalId: string;
    cwd: string;
    worktreePath?: string | null;
    cols?: number;
    rows?: number;
    env?: Record<string, string>;
}

interface Session {
    readonly threadId: string;
    readonly terminalId: string;
    readonly cwd: string;
    readonly worktreePath: string | null;
    readonly env: Record<string, string>;
    /** Null until the shell is spawned — see SPAWN_SIZE_GRACE_MS. */
    process: PtyProcess | null;
    history: HistoryBuffer;
    status: SessionStatus;
    exitCode: number | null;
    exitSignal: number | null;
    updatedAt: string;
    /** Anything written before the shell existed, replayed once it does. */
    pendingInput: string;
    /** Output chunks emitted so far — the attach boundary. See TerminalSnapshot. */
    sequence: number;
    /** Fires the spawn if no size ever arrives. */
    spawnTimer: ReturnType<typeof setTimeout> | null;
    /**
     * Set by `close` before it kills the process.
     *
     * Killing a PTY makes it fire `onExit`, so without this a closed terminal
     * reported BOTH `closed` and, a tick later, `exited`. The renderer caches an
     * attach stream per terminal id and reopening reuses it: the pane mounted,
     * saw the cached `exited`, concluded the shell had just died and closed its
     * own surface — the terminal appeared to open and vanish.
     */
    closing: boolean;
}

const key = (threadId: string, terminalId: string) => `${threadId}:${terminalId}`;

function newSession(input: OpenTerminalInput): Session {
    return {
        threadId: input.threadId,
        terminalId: input.terminalId,
        // An unreachable cwd would make the spawn throw with a message that says
        // nothing useful; fall back so a terminal still opens.
        cwd: existsSync(input.cwd) ? input.cwd : homedir(),
        worktreePath: input.worktreePath ?? null,
        env: paneEnv(input.env),
        process: null,
        history: emptyHistory(),
        status: "starting",
        exitCode: null,
        exitSignal: null,
        updatedAt: new Date().toISOString(),
        pendingInput: "",
        sequence: 0,
        spawnTimer: null,
        closing: false,
    };
}

function touch(session: Session): void {
    session.updatedAt = new Date().toISOString();
}

function cancelSpawnTimer(session: Session): void {
    if (session.spawnTimer === null) return;
    clearTimeout(session.spawnTimer);
    session.spawnTimer = null;
}

/** Dead sessions are rebuilt by `open` and ignored by `resize`. */
function isDead(session: Session): boolean {
    return session.status === "exited" || session.status === "error";
}

export declare interface TerminalManager {
    on(event: "output", listener: (event: TerminalOutput) => void): this;
}

export class TerminalManager extends EventEmitter {
    #sessions = new Map<string, Session>();
    readonly #spawn: PtySpawner;

    constructor(spawn: PtySpawner) {
        super();
        this.#spawn = spawn;
    }

    /** Reattaches when the id is already live; starts a shell otherwise. */
    open(input: OpenTerminalInput): TerminalSnapshot {
        // `error` joins `exited` as a dead session: reopening the pane is how a
        // user retries a spawn that failed for a transient reason.
        const existing = this.#sessions.get(key(input.threadId, input.terminalId));
        if (existing && !isDead(existing)) return snapshotOf(existing);

        const session = newSession(input);
        this.#sessions.set(key(input.threadId, input.terminalId), session);

        // A caller that already knows the geometry gets its shell immediately.
        if (input.cols !== undefined && input.rows !== undefined) {
            this.#start(session, input.cols, input.rows);
            return snapshotOf(session);
        }

        session.spawnTimer = setTimeout(() => {
            session.spawnTimer = null;
            if (session.process === null) this.#start(session, DEFAULT_COLS, DEFAULT_ROWS);
        }, SPAWN_SIZE_GRACE_MS);
        return snapshotOf(session);
    }

    /**
     * A fresh shell under the same id: the old one is killed without an
     * `exited` (see Session.closing), and the new one's `started` carries its
     * snapshot, so an attached pane swaps its scrollback for the new prompt
     * rather than reading the restart as the terminal going away.
     */
    restart(input: OpenTerminalInput): TerminalSnapshot {
        const existing = this.#sessions.get(key(input.threadId, input.terminalId));
        if (existing) stopSession(existing);
        this.#sessions.delete(key(input.threadId, input.terminalId));
        return this.open(input);
    }

    /**
     * Start the shell, now that its size is settled.
     *
     * The size is the whole point: a shell inherits `COLUMNS` from the PTY it is
     * born into, and zsh's very first act is to print `%` followed by
     * `COLUMNS - 1` spaces so the line wraps, then erase it with `CR space CR`
     * (its PROMPT_SP partial-line marker). Spawned at the placeholder 80 and
     * resized a moment later, that padding was too long for the real pane and a
     * stray `%` was left on the first line of every terminal.
     */
    #start(session: Session, cols: number, rows: number): void {
        let child: PtyProcess;
        try {
            child = this.#spawn({ ...paneShell(), cwd: session.cwd, cols, rows, env: session.env });
        } catch (error) {
            this.#fail(session, error);
            return;
        }
        session.process = child;
        session.status = "running";
        touch(session);
        this.#attach(session, child);

        // Before any output, so a listener holding a previous session's scrollback
        // clears it rather than appending this shell's prompt underneath.
        this.#emit(session, { type: "started", snapshot: snapshotOf(session) });

        if (session.pendingInput !== "") {
            child.write(session.pendingInput);
            session.pendingInput = "";
        }
    }

    /** Route a live shell's output and exit into the session and out as events. */
    #attach(session: Session, child: PtyProcess): void {
        child.onData((data) => this.#record(session, data));
        child.onExit(({ exitCode, signal }) => {
            session.status = "exited";
            session.exitCode = exitCode;
            session.exitSignal = signal ?? null;
            touch(session);
            // `close` already reported this terminal as closed and killing the PTY is
            // what brought us here — see Session.closing.
            if (session.closing) return;
            this.#emit(session, { type: "exited", exitCode, exitSignal: signal ?? null });
        });
    }

    /**
     * Append to scrollback and emit, counting the chunk with the append so a
     * snapshot taken at any point carries the count of exactly the chunks its
     * `history` already contains.
     */
    #record(session: Session, data: string): void {
        appendHistory(session.history, data);
        session.sequence += 1;
        touch(session);
        this.#emit(session, { type: "output", data, sequence: session.sequence });
    }

    /**
     * A shell that could not be spawned, reported into the pane rather than out
     * of the IPC call.
     *
     * The spawn happens on the first `resize` (see #start), so letting the throw
     * propagate rejected a resize with a message no user could act on, left the
     * session at `starting` forever and made every later resize try again.
     * Writing the reason into `history` is what puts it on screen: the pane
     * paints history verbatim.
     */
    #fail(session: Session, error: unknown): void {
        const reason = error instanceof Error ? error.message : String(error);
        session.status = "error";
        session.process = null;
        this.#record(session, `\r\nfx: could not start a shell in ${session.cwd}\r\n    ${reason}\r\n`);
        // Settles the pane's own status, which would otherwise sit on "starting"
        // waiting for a shell that is never coming.
        this.#emit(session, { type: "exited", exitCode: null, exitSignal: null });
    }

    #emit(session: Session, event: TerminalEvent): void {
        const output: TerminalOutput = { threadId: session.threadId, terminalId: session.terminalId, ...event };
        this.emit("output", output);
    }

    snapshot(threadId: string, terminalId: string): TerminalSnapshot | null {
        const session = this.#sessions.get(key(threadId, terminalId));
        return session ? snapshotOf(session) : null;
    }

    write(threadId: string, terminalId: string, data: string): void {
        const session = this.#sessions.get(key(threadId, terminalId));
        if (!session) return;
        // Typing before the shell has started is rare but real (a script runs a
        // command the moment it opens the panel); hold it rather than drop it.
        if (session.process === null) session.pendingInput += data;
        else session.process.write(data);
    }

    /**
     * The pane's real geometry — and, the first time, the shell's starting size.
     * Starting the shell here rather than in `open` is what keeps zsh's
     * partial-line marker off the screen; see #start.
     */
    resize(threadId: string, terminalId: string, cols: number, rows: number): void {
        const session = this.#sessions.get(key(threadId, terminalId));
        // `error` too, or a pane that keeps reporting its size would retry a
        // failing spawn on every one. Retrying is `open`'s job.
        if (!session || isDead(session)) return;
        // node-pty throws on a zero dimension, which a hidden panel can report.
        if (cols < 1 || rows < 1) return;
        if (session.process === null) {
            cancelSpawnTimer(session);
            this.#start(session, cols, rows);
            return;
        }
        session.process.resize(cols, rows);
    }

    clear(threadId: string, terminalId: string): void {
        const session = this.#sessions.get(key(threadId, terminalId));
        if (session) session.history = emptyHistory();
    }

    /** Closes one terminal, or every terminal of a thread when the id is absent
     *  — which is what the contract means by an optional terminalId. */
    close(threadId: string, terminalId?: string): void {
        const targets =
            terminalId === undefined
                ? [...this.#sessions.values()].filter((session) => session.threadId === threadId)
                : [this.#sessions.get(key(threadId, terminalId))].filter((s): s is Session => s !== undefined);

        for (const session of targets) {
            this.#sessions.delete(key(session.threadId, session.terminalId));
            stopSession(session);
            this.#emit(session, { type: "closed" });
        }
    }

    /**
     * Every live session, for the renderer's metadata subscription: the tab
     * labels, and which ids are taken — without it a terminal closed and
     * reopened got the same `term-1` back and collided with the stream the
     * previous one left behind.
     */
    list(): TerminalSnapshot[] {
        return [...this.#sessions.values()].map(snapshotOf);
    }

    /** Kills everything; called when the window or the host goes away. */
    closeAll(): void {
        for (const session of this.#sessions.values()) stopSession(session);
        this.#sessions.clear();
    }
}

/** Kill a session's shell (or its pending spawn) without reporting `exited`. */
function stopSession(session: Session): void {
    session.closing = true;
    cancelSpawnTimer(session);
    session.process?.kill();
}

function snapshotOf(session: Session): TerminalSnapshot {
    return {
        threadId: session.threadId,
        terminalId: session.terminalId,
        cwd: session.cwd,
        worktreePath: session.worktreePath,
        status: session.status,
        pid: session.status === "running" ? (session.process?.pid ?? null) : null,
        history: readHistory(session.history),
        exitCode: session.exitCode,
        exitSignal: session.exitSignal,
        label: session.cwd.slice(session.cwd.lastIndexOf("/") + 1) || "terminal",
        updatedAt: session.updatedAt,
        sequence: session.sequence,
    };
}
