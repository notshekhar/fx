import { UI_FENCE_LANGUAGE } from "@oren/genui/components";
import type { ScopedThreadRef } from "@loop/contracts";
import { Suspense, use } from "react";
import type { Components } from "react-markdown";
import { RenderErrorBoundary } from "../RenderErrorBoundary";
import { GenUiLinkContext } from "../chat/genui/genuiContext";
import { SpecBlock } from "../chat/genui/SpecBlock";
import {
  isScriptSandboxAvailable,
  openScriptSandbox,
  sandboxLanguageForFence,
} from "../../sandbox/scriptSandbox";
import { MarkdownCodeBlock } from "./MarkdownCodeBlock";
import { SuspenseShikiCodeBlock } from "./ShikiCodeBlock";
import {
  extractCodeBlock,
  extractFenceLanguage,
  extractFenceTitle,
  extractPreCodeMeta,
} from "./codeFence";
import { StreamingBlockContext } from "./streamingBlock";
import type { MarkdownComponentInputs } from "./types";

// A JS/TS block in a thread can be opened, edited and run in a Script Sandbox.
function sandboxOpener(
  threadRef: ScopedThreadRef | undefined,
  fenceLanguage: string,
  code: string,
) {
  const sandboxLanguage = sandboxLanguageForFence(fenceLanguage);
  if (!threadRef || !sandboxLanguage || !isScriptSandboxAvailable()) return undefined;
  return () => openScriptSandbox(threadRef, { language: sandboxLanguage, code });
}

/** Fenced code, and the UI a ```spec fence describes. */
export function codeBlockComponents({
  blockIndex,
  diffThemeName,
  followWebLink,
  resolvedTheme,
  threadRef,
}: MarkdownComponentInputs): Pick<Components, "pre"> {
  return {
    pre: function MarkdownPre({ node, children, ...props }) {
      const { isStreaming } = use(StreamingBlockContext);
      const codeBlock = extractCodeBlock(children);
      if (!codeBlock) {
        return <pre {...props}>{children}</pre>;
      }

      const language = extractFenceLanguage(codeBlock.className);
      const fenceTitle = extractFenceTitle(extractPreCodeMeta(node));
      const codeView = (
        <MarkdownCodeBlock
          code={codeBlock.code}
          language={language}
          fenceTitle={fenceTitle}
          theme={resolvedTheme}
          onOpenInSandbox={sandboxOpener(threadRef, language, codeBlock.code)}
        >
          <RenderErrorBoundary fallback={<pre {...props}>{children}</pre>}>
            <Suspense fallback={<pre {...props}>{children}</pre>}>
              <SuspenseShikiCodeBlock
                className={codeBlock.className}
                code={codeBlock.code}
                themeName={diffThemeName}
                isStreaming={isStreaming}
              />
            </Suspense>
          </RenderErrorBoundary>
        </MarkdownCodeBlock>
      );
      if (language !== UI_FENCE_LANGUAGE) return codeView;
      return (
        <RenderErrorBoundary fallback={codeView}>
          <GenUiLinkContext value={followWebLink}>
            <SpecBlock
              source={codeBlock.code}
              isStreaming={isStreaming}
              blockIndex={blockIndex}
              fallback={codeView}
            />
          </GenUiLinkContext>
        </RenderErrorBoundary>
      );
    },
  };
}
