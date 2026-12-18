/**
 * Delta's conversation layout: every row hangs off a 35px gutter. Your
 * avatar sits beside your messages and the input; the agent's mark sits on
 * the first row of each reply; the rest of a reply has an empty gutter.
 * Measured from Delta v0.33.0 (pi's gpui clone, entry_view.rs).
 *
 * The mark is centred in a 20px slot on the row's first text line, so it
 * lines up with the first line however tall the row grows.
 */
import { ClockIcon, UserRoundIcon } from "lucide-react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { CUSTOM_AVATAR, Face, isFaceId } from "../avatars/faces";
import type { ReactNode } from "react";

import type { ProviderDriverKind } from "@loop/contracts";
import { type GutterMark } from "./MessagesTimeline.logic";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

/**
 * The column the conversation, the queue and the input share, so they line
 * up: the canvas's full width, inset 15px from its edge. Prose keeps to a
 * readable measure inside it (`.chat-markdown`, TIMELINE_CONTENT_MAX_WIDTH);
 * tables, code and tool output use the whole width.
 */
export const READING_COLUMN = {
  // The end padding is the minimap's gutter (TIMELINE_MINIMAP_GUTTER).
  className: "w-full min-w-0 ps-[15px] pe-[64px]",
  style: {},
} as const;

/** The agent whose mark opens each reply. */
export interface TimelineAgent {
  readonly driverKind: ProviderDriverKind;
  readonly displayName: string;
}

/**
 * The person's mark: their own picture, a face, or a quiet figure when the
 * chosen picture is missing. A message still waiting for the agent wears a
 * clock, as in Delta.
 */
export function UserAvatar({ queued = false }: { readonly queued?: boolean }) {
  // Settings → General → Profile picture.
  const choice = useClientSettings((settings) => settings.profileAvatar);
  const image = useClientSettings((settings) => settings.profileImage);
  return (
    <span className="relative flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground">
      {choice === CUSTOM_AVATAR && image ? (
        <img alt="" src={image} className={cn("size-5 rounded-full object-cover", queued && "opacity-60")} />
      ) : isFaceId(choice) ? (
        <Face id={choice} className={queued ? "size-5 opacity-60" : "size-5"} />
      ) : (
        <UserRoundIcon aria-hidden className={queued ? "size-3 opacity-60" : "size-3"} />
      )}
      {queued ? (
        <span
          className="absolute -right-1 -bottom-1 flex size-3 items-center justify-center rounded-full bg-background text-muted-foreground"
          title="Queued — the agent reads it at its next step"
        >
          <ClockIcon aria-hidden className="size-2.5" />
        </span>
      ) : null}
    </span>
  );
}

function AgentMark({ agent }: { readonly agent: TimelineAgent | null }) {
  if (!agent) return null;
  return (
    <ProviderInstanceIcon
      className="size-3.5 text-muted-foreground"
      // The icon itself, not just its box: ProviderInstanceIcon draws it at 20px otherwise.
      iconClassName="size-3.5"
      displayName={agent.displayName}
      driverKind={agent.driverKind}
      showBadge={false}
    />
  );
}

export function GutterRow({
  mark,
  agent,
  queued = false,
  children,
}: {
  readonly mark: GutterMark | undefined;
  readonly agent: TimelineAgent | null;
  /** A user message the agent has not taken in yet. */
  readonly queued?: boolean;
  readonly children: ReactNode;
}) {
  // Settings → Show profile picture: off, the slot stays empty so rows keep their alignment.
  const showAvatar = useClientSettings((settings) => settings.showProfileAvatar);
  return (
    <div className="flex">
      <div className="w-[35px] shrink-0">
        <div className="flex h-5 w-5 items-center justify-center">
          {mark === "avatar" ? (
            showAvatar ? <UserAvatar queued={queued} /> : null
          ) : mark === "agent" ? (
            <AgentMark agent={agent} />
          ) : null}
        </div>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
