import type { ScopedThreadRef, ServerProviderSkill } from "@loop/contracts";
import type { DiffThemeName } from "../../lib/diffRendering";
import type { MarkdownFileLinkProps } from "./MarkdownFileLink";
import type { MarkdownLinkActions } from "./useMarkdownLinkActions";

export interface ChatMarkdownProps {
  text: string;
  cwd: string | undefined;
  threadRef?: ScopedThreadRef | undefined;
  onTaskListChange?: ((input: { markerOffset: number; checked: boolean }) => void) | undefined;
  isStreaming?: boolean;
  skills?: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
  className?: string;
  /** Treat single newlines as hard breaks — chat-style user input. */
  lineBreaks?: boolean;
  /**
   * Stamp each rendered block with the source lines it came from, so a
   * selection in the rendering can be turned back into a line range. Only the
   * file preview needs it; chat messages have no source file to point at.
   */
  sourceLines?: boolean;
}

/**
 * What the drawing of a block depends on. A change here makes new component
 * functions, which React treats as new elements and rebuilds the block for:
 * what changes with every streamed delta goes through StreamingBlockContext.
 */
export interface MarkdownComponentInputs extends MarkdownLinkActions {
  readonly blockIndex: number;
  readonly cwd: string | undefined;
  readonly diffThemeName: DiffThemeName;
  readonly fileLinkParentSuffixByPath: ReadonlyMap<string, string>;
  readonly onTaskListChange: ChatMarkdownProps["onTaskListChange"];
  readonly openInPreferredEditor: MarkdownFileLinkProps["onOpen"];
  readonly resolvedTheme: "light" | "dark";
  readonly skills: NonNullable<ChatMarkdownProps["skills"]>;
  readonly threadRef: ScopedThreadRef | undefined;
}
