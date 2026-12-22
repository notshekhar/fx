import { use } from "react";
import type { Components } from "react-markdown";
import { ContextChip } from "../chat/ContextChip";
import { parseContextHref } from "@loop/transcript";
import { resolveInlineCodeFileLinkMeta, type MarkdownFileLinkMeta } from "../../markdown-links";
import { isPreviewSupportedInRuntime } from "../../previewStateStore";
import { isBrowserPreviewFile } from "../../browser/openFileInPreview";
import { MarkdownFileLink } from "./MarkdownFileLink";
import { MarkdownWebLink } from "./MarkdownWebLink";
import { normalizeMarkdownLinkHrefKey } from "./fileLinkMeta";
import { nodeToPlainText, plainHastText } from "./plainText";
import { StreamingBlockContext } from "./streamingBlock";
import type { MarkdownComponentInputs } from "./types";

function fileLinkChip(
  {
    fileLinkParentSuffixByPath,
    resolvedTheme,
    threadRef,
    openInPreferredEditor,
    openMarkdownFileInPreview,
  }: MarkdownComponentInputs,
  fileLinkMeta: MarkdownFileLinkMeta,
  copyMarkdown: string,
  className?: string,
) {
  const parentSuffix = fileLinkParentSuffixByPath.get(fileLinkMeta.filePath);
  const labelParts = [fileLinkMeta.basename];
  if (typeof parentSuffix === "string" && parentSuffix.length > 0) {
    labelParts.push(parentSuffix);
  }
  if (fileLinkMeta.line) {
    labelParts.push(
      `L${fileLinkMeta.line}${fileLinkMeta.column ? `:C${fileLinkMeta.column}` : ""}`,
    );
  }

  return (
    <MarkdownFileLink
      href={fileLinkMeta.targetPath}
      targetPath={fileLinkMeta.targetPath}
      iconPath={fileLinkMeta.filePath}
      displayPath={fileLinkMeta.displayPath}
      workspaceRelativePath={fileLinkMeta.workspaceRelativePath}
      line={fileLinkMeta.line}
      label={labelParts.join(" · ")}
      copyMarkdown={copyMarkdown}
      theme={resolvedTheme}
      threadRef={threadRef}
      onOpen={openInPreferredEditor}
      onOpenInBrowser={
        threadRef &&
        isPreviewSupportedInRuntime() &&
        isBrowserPreviewFile(fileLinkMeta.filePath)
          ? openMarkdownFileInPreview
          : undefined
      }
      className={className}
    />
  );
}

/** Links, and inline code that names a file: a file becomes a chip that opens it. */
export function linkComponents(inputs: MarkdownComponentInputs): Pick<Components, "a" | "code"> {
  const { cwd, threadRef, openExternalLinkInPreview, followWebLink } = inputs;
  return {
    a: function MarkdownLink({ node, href, children, ...props }) {
      const { markdownFileLinkMetaByHref } = use(StreamingBlockContext);
      const contextRef = href ? parseContextHref(href) : null;
      if (contextRef) {
        return <ContextChip reference={contextRef} label={nodeToPlainText(children)} variant="chat" />;
      }
      const normalizedHref = href ? normalizeMarkdownLinkHrefKey(href) : "";
      const fileLinkMeta = normalizedHref ? markdownFileLinkMetaByHref.get(normalizedHref) : null;
      if (fileLinkMeta) {
        return fileLinkChip(
          inputs,
          fileLinkMeta,
          `[${fileLinkMeta.basename}](${normalizedHref})`,
          props.className,
        );
      }
      return (
        <MarkdownWebLink
          anchorProps={props}
          href={href}
          plainText={plainHastText(node)}
          threadRef={threadRef}
          openExternalLinkInPreview={openExternalLinkInPreview}
          followWebLink={followWebLink}
        >
          {children}
        </MarkdownWebLink>
      );
    },
    code: function MarkdownCode({ node, children, className, ...props }) {
      const { inlineCodeFileLinkMetaByText } = use(StreamingBlockContext);
      if (node?.properties?.dataInlineCode != null) {
        const codeText = nodeToPlainText(children);
        const fileLinkMeta =
          inlineCodeFileLinkMetaByText.get(codeText.trim()) ??
          resolveInlineCodeFileLinkMeta(codeText, cwd);
        if (fileLinkMeta) {
          return fileLinkChip(inputs, fileLinkMeta, `\`${codeText}\``);
        }
      }
      return (
        <code {...props} className={className}>
          {children}
        </code>
      );
    },
  };
}
