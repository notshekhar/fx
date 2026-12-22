export interface TerminalSnapshot {
  readonly threadId: string;
  readonly terminalId: string;
  readonly cwd: string;
  readonly worktreePath: string | null;
  readonly status: "starting" | "running" | "exited" | "error";
  readonly pid: number | null;
  readonly history: string;
  readonly exitCode: number | null;
  readonly exitSignal: number | null;
  readonly label: string;
  readonly updatedAt: string;
  /**
   * Output chunks this shell had produced when the snapshot was taken — the
   * boundary between `history` and live output. See `attachTerminal`.
   *
   * Optional because only a desktop shell new enough to report it does; an
   * attach that does not get one falls back to trusting `history` alone.
   */
  readonly sequence?: number;
}

export interface TerminalOutput {
  readonly threadId: string;
  readonly terminalId: string;
  readonly type: "output" | "exited" | "closed" | "started";
  /** Present on `started`: the freshly spawned shell. See attachTerminal. */
  readonly snapshot?: TerminalSnapshot;
  readonly data?: string;
  readonly exitCode?: number | null;
  readonly exitSignal?: number | null;
  /** On `output`: this chunk's position in the stream. See TerminalSnapshot. */
  readonly sequence?: number;
}

/** PTYs, which like the filesystem only the desktop shell can provide. */
export interface LoopPtyBridge {
  open(input: {
    threadId: string;
    terminalId: string;
    cwd: string;
    worktreePath?: string | null;
    cols?: number;
    rows?: number;
    env?: Record<string, string>;
  }): Promise<TerminalSnapshot>;
  /** Kill the shell and start a new one under the same id. Absent on an older shell. */
  restart?(input: {
    threadId: string;
    terminalId: string;
    cwd: string;
    worktreePath?: string | null;
    cols: number;
    rows: number;
    env?: Record<string, string>;
  }): Promise<TerminalSnapshot>;
  snapshot(threadId: string, terminalId: string): Promise<TerminalSnapshot | null>;
  /** Absent on a shell predating the metadata subscription; callers check. */
  list?(): Promise<readonly TerminalSnapshot[]>;
  write(threadId: string, terminalId: string, data: string): Promise<void>;
  resize(threadId: string, terminalId: string, cols: number, rows: number): Promise<void>;
  clear(threadId: string, terminalId: string): Promise<void>;
  close(threadId: string, terminalId: string | undefined): Promise<void>;
  onOutput(listener: (event: TerminalOutput) => void): () => void;
}
