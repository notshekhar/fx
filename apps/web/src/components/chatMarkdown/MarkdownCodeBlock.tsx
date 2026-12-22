import { PlayIcon, WrapTextIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PierreEntryIcon } from "../chat/PierreEntryIcon";
import {
  hasSpecificPierreIconForFileName,
  syntheticFileNameForLanguageId,
} from "../../pierre-icons";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  ChromeAction,
  CopiedIcon,
  readInitialWordWrapSetting,
  useCopyWithNotice,
} from "./blockChrome";

/**
 * Filename titles render icon + text; language-only titles render just the
 * icon (redundant next to its own name) and fall back to the language text
 * when no specific icon exists or it fails to load.
 */
function MarkdownCodeBlockTitleContent({
  fenceTitle,
  language,
  theme,
}: {
  fenceTitle: string | null;
  language: string;
  theme: "light" | "dark";
}) {
  if (fenceTitle) {
    return (
      <>
        <PierreEntryIcon pathValue={fenceTitle} kind="file" theme={theme} className="size-3.5" />
        <span className="truncate">{fenceTitle}</span>
      </>
    );
  }

  const fileName = syntheticFileNameForLanguageId(language);
  if (!hasSpecificPierreIconForFileName(fileName)) {
    return <span className="truncate">{language}</span>;
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="inline-flex shrink-0 rounded-sm" aria-label={`Language: ${language}`} />
        }
      >
        <PierreEntryIcon pathValue={fileName} kind="file" theme={theme} className="size-3.5" />
      </TooltipTrigger>
      <TooltipPopup side="top">{language}</TooltipPopup>
    </Tooltip>
  );
}

export function MarkdownCodeBlock({
  code,
  language,
  fenceTitle,
  theme,
  onOpenInSandbox,
  children,
}: {
  code: string;
  language: string;
  fenceTitle: string | null;
  theme: "light" | "dark";
  /** Set for JS/TS blocks in a thread, where the code can be run in a Script Sandbox. */
  onOpenInSandbox?: (() => void) | undefined;
  children: ReactNode;
}) {
  const [wrapped, setWrapped] = useState(readInitialWordWrapSetting);
  const { copied, copy } = useCopyWithNotice();

  return (
    <div
      className="chat-markdown-codeblock border border-border/70 bg-secondary leading-snug dark:border-transparent dark:bg-input/32"
      data-language={language}
      data-wrap={wrapped ? "true" : "false"}
    >
      <div className="chat-markdown-codeblock-header select-none">
        <span className="chat-markdown-codeblock-title">
          <MarkdownCodeBlockTitleContent
            fenceTitle={fenceTitle}
            language={language}
            theme={theme}
          />
        </span>
        <span className="flex items-center gap-0.5" role="toolbar" aria-label="Code block actions">
          {onOpenInSandbox ? (
            <ChromeAction label="Open in Script Sandbox" onClick={onOpenInSandbox}>
              <PlayIcon className="size-3" />
            </ChromeAction>
          ) : null}
          <ChromeAction
            label={wrapped ? "Disable line wrap" : "Wrap lines"}
            pressed={wrapped}
            onClick={() => setWrapped((value) => !value)}
          >
            <WrapTextIcon className="size-3" />
          </ChromeAction>
          <ChromeAction
            label={copied ? "Copied" : "Copy code"}
            onClick={() =>
              copy(code, {
                operation: "copy-code-block",
                language,
                ...(fenceTitle ? { fenceTitle } : {}),
              })
            }
          >
            <CopiedIcon copied={copied} />
          </ChromeAction>
        </span>
      </div>
      {children}
    </div>
  );
}
