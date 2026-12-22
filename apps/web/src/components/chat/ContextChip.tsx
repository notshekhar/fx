/**
 * A thread, project, model or pull request referenced in a message — the chip
 * the composer and the sent message draw for an `oren-context://` link.
 */
import type { ContextKind, ContextRef } from "@loop/transcript";
import { BoxIcon, FolderIcon, GitPullRequestIcon, MessageSquareIcon, type LucideIcon } from "lucide-react";

import {
  CHAT_INLINE_CHIP_CLASS_NAME,
  CHAT_INLINE_CHIP_LABEL_CLASS_NAME,
  COMPOSER_INLINE_CHIP_CLASS_NAME,
  COMPOSER_INLINE_CHIP_ICON_CLASS_NAME,
  COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME,
} from "../composerInlineChip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const ICONS: Record<ContextKind, LucideIcon> = {
  thread: MessageSquareIcon,
  project: FolderIcon,
  model: BoxIcon,
  pr: GitPullRequestIcon,
};

const KIND_NAMES: Record<ContextKind, string> = {
  thread: "Thread",
  project: "Project",
  model: "Model",
  pr: "Pull request",
};

export function ContextKindIcon(props: { kind: ContextKind; className?: string }) {
  const Icon = ICONS[props.kind];
  return <Icon className={props.className} aria-hidden="true" />;
}

/** The line under a chip's hover: what it points at. */
export function contextDetail(ref: ContextRef): string {
  if (ref.kind === "pr") return ref.params["url"] ?? `#${ref.value}`;
  if (ref.kind === "thread") return `Thread ${ref.value} — the agent reads it on demand`;
  return ref.value;
}

/** `composer`: inside the editor, not selectable; `chat`: in a sent message. */
export function ContextChip(props: { reference: ContextRef; label: string; variant: "composer" | "chat" }) {
  const composer = props.variant === "composer";
  const chip = (
    <span
      className={composer ? COMPOSER_INLINE_CHIP_CLASS_NAME : CHAT_INLINE_CHIP_CLASS_NAME}
      contentEditable={composer ? false : undefined}
      spellCheck={false}
      data-context-chip={props.reference.kind}
      aria-label={`${KIND_NAMES[props.reference.kind]}: ${props.label}`}
    >
      <ContextKindIcon kind={props.reference.kind} className={COMPOSER_INLINE_CHIP_ICON_CLASS_NAME} />
      <span className={composer ? COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME : CHAT_INLINE_CHIP_LABEL_CLASS_NAME}>
        {props.label}
      </span>
    </span>
  );
  return (
    <Tooltip>
      <TooltipTrigger render={chip} />
      <TooltipPopup side="top" className="max-w-120 whitespace-normal leading-tight wrap-anywhere">
        {contextDetail(props.reference)}
      </TooltipPopup>
    </Tooltip>
  );
}
