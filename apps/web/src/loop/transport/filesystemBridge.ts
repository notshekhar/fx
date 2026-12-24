export interface WorkspaceEntry {
  readonly path: string;
  readonly kind: "file" | "directory";
}

export type ReadWorkspaceFileResult =
  | {
      readonly ok: true;
      readonly relativePath: string;
      readonly contents: string;
      readonly byteLength: number;
      readonly truncated: boolean;
    }
  | { readonly ok: false; readonly failure: string };

export type ReadWorkspaceAssetResult =
  | { readonly ok: true; readonly data: Uint8Array; readonly mimeType: string }
  | { readonly ok: false; readonly failure: string };

export type WriteWorkspaceFileResult =
  | { readonly ok: true; readonly relativePath: string }
  | { readonly ok: false; readonly failure: string };

export interface ContentSearchRequest {
  readonly cwd: string;
  readonly query: string;
  readonly limit: number;
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
  readonly useRegex: boolean;
}

export type ContentSearchReply =
  | {
      readonly ok: true;
      readonly value: {
        readonly matches: readonly {
          readonly path: string;
          readonly lineNumber: number;
          readonly lineContent: string;
          readonly matchRanges: readonly { readonly start: number; readonly end: number }[];
        }[];
        readonly truncated: boolean;
        readonly regexFallbackError?: string;
      };
    }
  | { readonly ok: false; readonly error: string };

/** One `oren.json` action, as the desktop's workspace/projectConfig.ts reads it. */
export interface ProjectScriptInfo {
  readonly id: string;
  readonly name: string;
  readonly command: string;
  readonly icon: "play" | "test" | "lint" | "configure" | "build" | "debug";
  readonly runOnWorktreeCreate: boolean;
  readonly async: boolean;
  readonly runOnSettle: boolean;
  readonly keybinding?: string;
  readonly previewUrl?: string;
  readonly autoOpenPreview?: boolean;
}

export interface ProjectConfigReply {
  readonly scripts: readonly ProjectScriptInfo[];
  readonly error?: string;
}

export interface BrowseEntry {
  readonly name: string;
  readonly fullPath: string;
}

/**
 * Filesystem access, which only the desktop shell has.
 *
 * loop speaks an agent protocol with no file operations, and a browser has no
 * filesystem, so this is the one capability that genuinely differs between the
 * two shells rather than merely being routed differently.
 */
export interface LoopFilesystemBridge {
  list(cwd: string): Promise<{ entries: readonly WorkspaceEntry[]; truncated: boolean }>;
  read(cwd: string, relativePath: string): Promise<ReadWorkspaceFileResult>;
  /** Absent on a shell predating editable files; callers check. */
  write?(cwd: string, relativePath: string, contents: string): Promise<WriteWorkspaceFileResult>;
  /**
   * Raw bytes for a non-text file. Optional: older shells only have `read`,
   * which refuses binary, and the caller falls back to reporting the asset as
   * unavailable rather than crashing.
   */
  readAsset?(absolutePath: string): Promise<ReadWorkspaceAssetResult>;
  /** `withFiles` lists the folder's files too; an older oren leaves them out. */
  browse(
    partialPath: string,
    cwd: string | undefined,
    withFiles?: boolean,
  ): Promise<{ parentPath: string; entries: readonly BrowseEntry[]; files?: readonly BrowseEntry[] } | null>;
  /**
   * Content search over the project (ripgrep, or a walk without it). Optional:
   * a shell predating ⌘⇧F answers "not supported" instead of an empty list.
   */
  searchContents?(input: ContentSearchRequest): Promise<ContentSearchReply>;
  /** The project's `oren.json` actions. Optional: an older shell has no project scripts. */
  projectConfig?(cwd: string): Promise<ProjectConfigReply>;
  /**
   * Make a folder, for "Create & Add" in the project picker. Optional: a shell
   * predating it cannot create the folder, and the caller says so rather than
   * failing with the browse's "that is not a folder".
   */
  createDirectory?(
    path: string,
  ): Promise<{ ok: true; path: string } | { ok: false; failure: string }>;
}
