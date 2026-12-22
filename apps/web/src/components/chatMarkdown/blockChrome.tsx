import { CheckIcon, CopyIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Button } from "../ui/button";
import { getClientSettings } from "../../hooks/useSettings";
import { type MarkdownActionFailureContext, reportMarkdownActionFailure } from "./actionFailure";

/** What the header of a code block and the footer of a table share. */

export function readInitialWordWrapSetting(): boolean {
  return getClientSettings().wordWrap;
}

/** Copies text, and says so for a moment. */
export function useCopyWithNotice() {
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const copy = useCallback((text: string, failure: MarkdownActionFailureContext) => {
    if (typeof navigator === "undefined" || navigator.clipboard == null) {
      return;
    }
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        if (copiedTimerRef.current != null) {
          clearTimeout(copiedTimerRef.current);
        }
        setCopied(true);
        copiedTimerRef.current = setTimeout(() => {
          setCopied(false);
          copiedTimerRef.current = null;
        }, 1200);
      })
      .catch((cause) => {
        reportMarkdownActionFailure(failure, cause);
      });
  }, []);

  useEffect(
    () => () => {
      if (copiedTimerRef.current != null) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    },
    [],
  );

  return { copied, copy };
}

export function CopiedIcon({ copied }: { copied: boolean }) {
  return copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />;
}

/** One small icon button, named by its tooltip. */
export function ChromeAction({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  /** Set for a button that turns something on and off. */
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="chat-markdown-chrome-action"
              aria-pressed={pressed}
              onClick={onClick}
              aria-label={label}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
