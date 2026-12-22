import { type ClipboardEvent as ReactClipboardEvent, useCallback, memo, useMemo } from "react";
import { chatMarkdownClipboardPayload } from "../markdown-clipboard";
import { splitMarkdownBlocks } from "./chatMarkdownBlocks";
import { cn } from "../lib/utils";
import { ChatMarkdownBlock } from "./chatMarkdown/ChatMarkdownBlock";
import { useFileLinkParentSuffixByPath } from "./chatMarkdown/fileLinkParentSuffix";
import type { ChatMarkdownProps } from "./chatMarkdown/types";

function ChatMarkdown(props: ChatMarkdownProps) {
  const {
    text,
    cwd,
    className,
    isStreaming = false,
    onTaskListChange,
    sourceLines = false,
  } = props;
  // Task-list toggles and source-line stamps count offsets from the start of
  // the whole text, so those renderings stay in one piece.
  const blocks = useMemo(
    () => (onTaskListChange || sourceLines ? [text] : splitMarkdownBlocks(text)),
    [onTaskListChange, sourceLines, text],
  );
  const fileLinkParentSuffixByPath = useFileLinkParentSuffixByPath(text, cwd);
  // Re-emit highlighted content as markdown so copying out of the rendered
  // view keeps links, emphasis, lists, and code fences intact.
  const handleCopy = useCallback((event: ReactClipboardEvent<HTMLDivElement>) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !event.clipboardData) return;
    const payload = chatMarkdownClipboardPayload(selection);
    if (!payload) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", payload.text);
    event.clipboardData.setData("text/html", payload.html);
  }, []);

  return (
    <div
      className={cn(
        "chat-markdown w-full min-w-0 text-sm leading-relaxed text-foreground",
        className,
      )}
      onCopy={handleCopy}
    >
      {blocks.map((block, index) => (
        <ChatMarkdownBlock
          // Blocks only ever grow at the end, so the index is a stable key.
          // eslint-disable-next-line react/no-array-index-key
          key={index}
          {...props}
          text={block}
          // Only the last block can still be mid-write; a code block above it
          // is finished and highlights straight away.
          isStreaming={isStreaming && index === blocks.length - 1}
          fileLinkParentSuffixByPath={fileLinkParentSuffixByPath}
          blockIndex={index}
        />
      ))}
    </div>
  );
}

export default memo(ChatMarkdown);
