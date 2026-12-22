/**
 * What an empty new thread offers under its input: a few ways to begin, and
 * the keys that bring something into the message. Gone once anything is typed.
 */
import { BugIcon, GitCompareIcon, type LucideIcon, MapIcon } from "lucide-react";

import { useComposerThreadDraft } from "~/composerDraftStore";
import type { ComposerThreadTarget } from "~/composerDraftStore/types";
import { cn } from "~/lib/utils";
import { Kbd } from "../ui/kbd";
import { READING_COLUMN } from "./TimelineGutter";

interface Starter {
  readonly icon: LucideIcon;
  readonly label: string;
  /** Written into the input for the person to finish or send, never sent for them. */
  readonly prompt: string;
}

export const STARTERS: readonly Starter[] = [
  { icon: MapIcon, label: "Explain this project", prompt: "Explain how this project is put together and where the main parts live." },
  { icon: GitCompareIcon, label: "Review my changes", prompt: "Review my uncommitted changes and point out anything wrong." },
  { icon: BugIcon, label: "Fix a bug", prompt: "Find and fix this bug: " },
];

const INPUT_KEYS = [
  { key: "/", brings: "commands" },
  { key: "@", brings: "files and threads" },
  { key: "#", brings: "pull requests" },
  { key: "!", brings: "a terminal command" },
] as const;

export function NewThreadStart({
  draft,
  onInsert,
}: {
  readonly draft: ComposerThreadTarget;
  readonly onInsert: (text: string) => void;
}) {
  if (useComposerThreadDraft(draft).prompt) return null;
  return (
    <div className={cn(READING_COLUMN.className, "canvas-zoom")} data-new-thread-start="true">
      {/* Past the gutter, so it lines up with the input's text. */}
      <div className="flex flex-col items-start gap-4 pt-5 pl-[35px]">
        <div className="-ml-2 flex flex-col items-start">
          {STARTERS.map(({ icon: Icon, label, prompt }) => (
            <button
              key={label}
              type="button"
              onClick={() => onInsert(prompt)}
              className="group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-muted-foreground outline-hidden transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon aria-hidden className="size-3.5 shrink-0 opacity-80 group-hover:opacity-100" />
              {label}
            </button>
          ))}
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground/80">
          {INPUT_KEYS.map(({ key, brings }) => (
            <span key={key} className="flex items-center gap-1.5">
              <Kbd>{key}</Kbd>
              {brings}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
