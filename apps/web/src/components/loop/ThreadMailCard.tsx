/**
 * What another thread wrote into this one, drawn as a card.
 *
 * A subthread opens with its parent's brief, a parent hears back when a
 * subthread finishes ("Thread update"), and a parent can send a subthread a
 * follow-up. Each arrives as a user message in the transcript, but the person
 * never typed it — so it must not look like a user bubble. The card says what
 * it is, who sent it (their title opens their thread), then the text.
 *
 * Ported from loop's LoopTeam.tsx, minus the team machinery oren has no use
 * for: oren's children are plain subthreads, with no lanes, board or roster.
 */
import type { EnvironmentId, ScopedThreadRef } from "@loop/contracts";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, CircleCheckIcon, MailIcon, NetworkIcon, RefreshCwIcon } from "lucide-react";
import { memo, useState } from "react";

import { cn } from "../../lib/utils";
import ChatMarkdown from "../ChatMarkdown";
import type { LoopTeamEntry, LoopTeamPeer } from "./loopEntry";

type CardKind = "brief" | "message" | "report" | "update";

const CARD_LOOK: Record<CardKind, { label: string; icon: typeof MailIcon; chipClass: string }> = {
  brief: { label: "Brief", icon: NetworkIcon, chipClass: "bg-chip-blue text-chip-blue-foreground" },
  message: { label: "Message", icon: MailIcon, chipClass: "bg-chip-violet text-chip-violet-foreground" },
  report: {
    label: "Thread update",
    icon: CircleCheckIcon,
    chipClass: "bg-chip-green text-chip-green-foreground",
  },
  update: { label: "Update", icon: RefreshCwIcon, chipClass: "bg-chip-neutral text-chip-neutral-foreground" },
};

/** Past this, a card shows its top and a "Show all" — a report can carry a whole reply. */
const LONG_TEXT_CHARS = 900;

/** The sender's title, opening their thread. */
function SenderLink({ from, environmentId }: { from: LoopTeamPeer; environmentId: EnvironmentId | undefined }) {
  const pill = (
    <>
      <span className="min-w-0 truncate">{from.title}</span>
      <ArrowUpRightIcon aria-hidden className="size-3 shrink-0 opacity-60" />
    </>
  );
  const className =
    "inline-flex h-5 min-w-0 max-w-64 items-center gap-0.5 rounded-md bg-muted/70 px-1.5 font-medium text-[11.5px] text-foreground/80";
  if (!environmentId) return <span className={className}>{pill}</span>;
  return (
    <Link
      aria-label={`Open ${from.title}`}
      className={cn(
        className,
        "outline-hidden transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
      )}
      params={{ environmentId, threadId: from.threadId }}
      to="/$environmentId/$threadId"
    >
      {pill}
    </Link>
  );
}

function CardBody({
  text,
  cwd,
  threadRef,
}: {
  text: string;
  cwd: string | undefined;
  threadRef: ScopedThreadRef | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > LONG_TEXT_CHARS;
  const clamped = long && !expanded;
  return (
    <>
      <div
        className={cn(
          "relative py-0.5 text-[13px] text-foreground/85",
          clamped &&
            "max-h-44 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]",
        )}
      >
        <ChatMarkdown cwd={cwd} text={text.trim()} {...(threadRef ? { threadRef } : {})} />
      </div>
      {long ? (
        <button
          className="mt-1 cursor-pointer rounded-sm text-[12px] text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setExpanded((value) => !value)}
          type="button"
        >
          {expanded ? "Show less" : "Show all"}
        </button>
      ) : null}
    </>
  );
}

function Card({
  kind,
  from,
  text,
  cwd,
  threadRef,
}: {
  kind: CardKind;
  from: LoopTeamPeer | undefined;
  text: string;
  cwd: string | undefined;
  threadRef: ScopedThreadRef | null;
}) {
  const look = CARD_LOOK[kind];
  const Icon = look.icon;
  return (
    <div className="my-1.5 overflow-hidden rounded-xl border border-border bg-card/60">
      <div className="flex min-w-0 items-center gap-2 px-3 pt-2.5 pb-1">
        <span
          className={cn(
            "inline-flex h-5 shrink-0 items-center gap-1 rounded-lg px-1.5 font-medium text-[11px]",
            look.chipClass,
          )}
        >
          <Icon aria-hidden className="size-3" />
          {look.label}
        </span>
        {from ? (
          <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
            from <SenderLink environmentId={threadRef?.environmentId} from={from} />
          </span>
        ) : null}
      </div>
      {text.trim() ? (
        <div className="px-3 pb-2.5">
          <CardBody cwd={cwd} text={text} threadRef={threadRef} />
        </div>
      ) : null}
    </div>
  );
}

export const ThreadMailCard = memo(function ThreadMailCard({
  team,
  threadRef,
  cwd,
}: {
  team: LoopTeamEntry;
  threadRef: ScopedThreadRef | null;
  /** Where relative file links in the text resolve from. */
  cwd: string | undefined;
}) {
  if (team.kind === "spawn") {
    return <Card cwd={cwd} from={team.from} kind="brief" text={team.text ?? ""} threadRef={threadRef} />;
  }
  return (
    <div className="py-px">
      {(team.mail ?? []).map((mail) => (
        <Card
          cwd={cwd}
          from={mail.from}
          key={`${mail.id}-${mail.ts}`}
          kind={mail.kind}
          text={mail.text}
          threadRef={threadRef}
        />
      ))}
    </div>
  );
});
