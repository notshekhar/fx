/**
 * Delta's conversation layout: every row hangs off a 35px gutter. Your
 * avatar sits beside your messages and the input; the agent's mark sits on
 * the first row of each reply; the rest of a reply has an empty gutter.
 * Measured from Delta v0.33.0 (pi's gpui clone, entry_view.rs).
 *
 * The mark is centred in a 20px slot on the row's first text line, so it
 * lines up with the first line however tall the row grows.
 */
import { UserRoundIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { ProviderDriverKind } from "@loop/contracts";
import { TIMELINE_CONTENT_MAX_WIDTH, type GutterMark } from "./MessagesTimeline.logic";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

/**
 * The reading column the conversation, the queue and the input share, so
 * they line up: left-aligned, 760px at most, inset 15px from the canvas edge.
 */
export const READING_COLUMN = {
  className: "w-full min-w-0 px-[15px]",
  style: { maxWidth: TIMELINE_CONTENT_MAX_WIDTH },
} as const;

/** The agent whose mark opens each reply. */
export interface TimelineAgent {
  readonly driverKind: ProviderDriverKind;
  readonly displayName: string;
}

/** The person's mark: Delta shows their picture; fx has none, so a quiet figure. */
export function UserAvatar() {
  return (
    <span className="flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground">
      <UserRoundIcon aria-hidden className="size-3" />
    </span>
  );
}

function AgentMark({ agent }: { readonly agent: TimelineAgent | null }) {
  if (!agent) return null;
  return (
    <ProviderInstanceIcon
      className="size-4 text-muted-foreground"
      displayName={agent.displayName}
      driverKind={agent.driverKind}
      showBadge={false}
    />
  );
}

export function GutterRow({
  mark,
  agent,
  children,
}: {
  readonly mark: GutterMark | undefined;
  readonly agent: TimelineAgent | null;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex">
      <div className="w-[35px] shrink-0">
        <div className="flex h-5 w-5 items-center justify-center">
          {mark === "avatar" ? (
            <UserAvatar />
          ) : mark === "agent" ? (
            <AgentMark agent={agent} />
          ) : null}
        </div>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
