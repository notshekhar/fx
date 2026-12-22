import { createContext } from "react";
import type { MarkdownFileLinkMeta } from "../../markdown-links";

/**
 * What a block's markdown components read that changes with every streamed
 * delta. It reaches them through context rather than the `components` memo:
 * react-markdown uses each component function as an element type, so a new
 * `components` object per delta made React tear down and rebuild everything
 * the block drew — a ```spec UI was remounted on every chunk, which froze the
 * thread while a big UI streamed and dropped focus from its inputs.
 */
export interface StreamingBlockInputs {
  readonly text: string;
  readonly isStreaming: boolean;
  readonly markdownFileLinkMetaByHref: ReadonlyMap<string, MarkdownFileLinkMeta>;
  readonly inlineCodeFileLinkMetaByText: ReadonlyMap<string, MarkdownFileLinkMeta>;
}

export const StreamingBlockContext = createContext<StreamingBlockInputs>({
  text: "",
  isStreaming: false,
  markdownFileLinkMetaByHref: new Map(),
  inlineCodeFileLinkMetaByText: new Map(),
});
