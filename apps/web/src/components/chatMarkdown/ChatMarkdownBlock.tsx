import { useAtomValue } from "@effect/atom-react";
import type { EditorId, ServerProviderSkill } from "@loop/contracts";
import { useCallback, memo, useMemo } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import { CONTEXT_SCHEME } from "@loop/transcript";
import { useOpenInPreferredEditor } from "../../editorPreferences";
import { resolveDiffThemeName } from "../../lib/diffRendering";
import { useTheme } from "../../hooks/useTheme";
import { rewriteMarkdownFileUriHref } from "../../markdown-links";
import { useActiveEnvironmentId } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useFileLinkMeta } from "./fileLinkMeta";
import { createMarkdownComponents } from "./markdownComponents";
import {
  CHAT_MARKDOWN_REHYPE_PLUGINS,
  CHAT_MARKDOWN_REHYPE_PLUGINS_WITH_SOURCE_LINES,
  CHAT_MARKDOWN_REMARK_PLUGINS,
  CHAT_MARKDOWN_REMARK_PLUGINS_WITH_BREAKS,
} from "./plugins";
import { StreamingBlockContext, type StreamingBlockInputs } from "./streamingBlock";
import type { ChatMarkdownProps } from "./types";
import { useMarkdownLinkActions } from "./useMarkdownLinkActions";

const EMPTY_MARKDOWN_SKILLS: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">> = [];
// One array for "no editors", so the editor opener (and the components built on it) holds still.
const NO_EDITORS: ReadonlyArray<EditorId> = [];

interface ChatMarkdownBlockProps extends Omit<ChatMarkdownProps, "className"> {
  /** Worked out over the whole message, so two `index.ts` links in different
   * blocks still tell each other apart. */
  fileLinkParentSuffixByPath: ReadonlyMap<string, string>;
  /** Its place in the message; a ```spec UI keeps its live state by it. */
  blockIndex: number;
}

/**
 * One top-level block of a message (see chatMarkdownBlocks.ts), memoized on
 * its source: a streaming reply re-renders only the block being written.
 */
export const ChatMarkdownBlock = memo(function ChatMarkdownBlock({
  text,
  cwd,
  threadRef,
  onTaskListChange,
  isStreaming = false,
  skills = EMPTY_MARKDOWN_SKILLS,
  lineBreaks = false,
  sourceLines = false,
  fileLinkParentSuffixByPath,
  blockIndex,
}: ChatMarkdownBlockProps) {
  const { resolvedTheme } = useTheme();
  const environmentId = useActiveEnvironmentId();
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const openInPreferredEditor = useOpenInPreferredEditor(
    environmentId,
    serverConfig?.availableEditors ?? NO_EDITORS,
  );
  const diffThemeName = resolveDiffThemeName(resolvedTheme);
  const { markdownFileLinkMetaByHref, inlineCodeFileLinkMetaByText } = useFileLinkMeta(text, cwd);
  const markdownUrlTransform = useCallback((href: string) => {
    if (href.startsWith(CONTEXT_SCHEME)) return href;
    return rewriteMarkdownFileUriHref(href) ?? defaultUrlTransform(href);
  }, []);
  const { openExternalLinkInPreview, followWebLink, openMarkdownFileInPreview } =
    useMarkdownLinkActions(threadRef);
  const markdownComponents = useMemo(
    () =>
      createMarkdownComponents({
        blockIndex,
        cwd,
        diffThemeName,
        fileLinkParentSuffixByPath,
        onTaskListChange,
        openInPreferredEditor,
        openExternalLinkInPreview,
        followWebLink,
        openMarkdownFileInPreview,
        resolvedTheme,
        skills,
        threadRef,
      }),
    [
      blockIndex,
      cwd,
      diffThemeName,
      fileLinkParentSuffixByPath,
      onTaskListChange,
      openInPreferredEditor,
      openExternalLinkInPreview,
      followWebLink,
      openMarkdownFileInPreview,
      resolvedTheme,
      skills,
      threadRef,
    ],
  );

  const streamingInputs = useMemo<StreamingBlockInputs>(
    () => ({ text, isStreaming, markdownFileLinkMetaByHref, inlineCodeFileLinkMetaByText }),
    [text, isStreaming, markdownFileLinkMetaByHref, inlineCodeFileLinkMetaByText],
  );

  return (
    <StreamingBlockContext value={streamingInputs}>
      <ReactMarkdown
        remarkPlugins={
          lineBreaks ? CHAT_MARKDOWN_REMARK_PLUGINS_WITH_BREAKS : CHAT_MARKDOWN_REMARK_PLUGINS
        }
        rehypePlugins={
          sourceLines ? CHAT_MARKDOWN_REHYPE_PLUGINS_WITH_SOURCE_LINES : CHAT_MARKDOWN_REHYPE_PLUGINS
        }
        components={markdownComponents}
        urlTransform={markdownUrlTransform}
      >
        {text}
      </ReactMarkdown>
    </StreamingBlockContext>
  );
});
