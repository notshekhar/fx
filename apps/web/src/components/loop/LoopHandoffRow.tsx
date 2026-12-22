/**
 * Where oren caught an agent up on the thread — a context handoff, t3code's
 * row of the same name.
 *
 * A thread can switch agents between turns, and each agent has its own
 * session. When a session missed part of the thread (another agent answered,
 * or its earlier session couldn't be resumed), oren put what it missed ahead of
 * the person's message. Nothing else on screen says so, and without a marker
 * the agent seems to simply know — or, before this existed, to have
 * forgotten. So it draws as a divider like a compaction: a statement about
 * the conversation, not part of it, opening to say what was sent.
 */
import { ArrowRightIcon, ArrowRightLeftIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { memo, useState } from "react";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import type { TimelineAgent } from "../chat/TimelineGutter";
import type { LoopHandoffEntry } from "./loopEntry";

type Agents = ReadonlyMap<string, TimelineAgent>;

const nameOf = (agents: Agents, instanceId: string) => agents.get(instanceId)?.displayName ?? instanceId;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What was sent, in a sentence: the open row's explanation. */
export function handoffDetail(handoff: LoopHandoffEntry, agents: Agents): string {
  const to = nameOf(agents, handoff.to);
  const why =
    handoff.kind === "delta"
      ? `${to} resumed its own session, which hadn't seen the last turns here`
      : `${to}'s session hadn't seen this thread`;
  const parts = [
    ...(handoff.summary ? ["the summary from the last compaction"] : []),
    ...(handoff.messages > 0 ? [handoff.kind === "delta" ? `the ${plural(handoff.messages, "message")} it missed` : `the last ${plural(handoff.messages, "message")}`] : []),
  ];
  const sent = parts.length > 0 ? parts.join(" and ") : "the conversation so far";
  const left = handoff.omitted > 0 ? ` ${plural(handoff.omitted, "older message")} didn't fit and were left out; it can read them with thread_read.` : "";
  return `${why}, so oren sent it ${sent} ahead of your message.${left}`;
}

function AgentLabel({ agents, instanceId }: { readonly agents: Agents; readonly instanceId: string }) {
  const agent = agents.get(instanceId);
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      {agent ? (
        <ProviderInstanceIcon
          className="size-3 text-muted-foreground"
          // The icon itself, not just its box: ProviderInstanceIcon draws it at 20px otherwise.
          iconClassName="size-3"
          displayName={agent.displayName}
          driverKind={agent.driverKind}
          showBadge={false}
        />
      ) : null}
      <span className="truncate font-medium text-foreground/70">{nameOf(agents, instanceId)}</span>
    </span>
  );
}

export const LoopHandoffRow = memo(function LoopHandoffRow({
  handoff,
  agents,
}: {
  handoff: LoopHandoffEntry;
  agents: Agents;
}) {
  const [expanded, setExpanded] = useState(false);
  // A session of the same agent caught up after a failed resume: "opencode → opencode" says nothing.
  const from = handoff.from.filter((agent) => agent !== handoff.to);

  return (
    <div className="my-2">
      <div className="flex items-center gap-2">
        <span aria-hidden className="h-px flex-1 bg-border/70" />
        <button
          aria-expanded={expanded}
          className="flex min-w-0 shrink items-center gap-1.5 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground/80 hover:border-border hover:text-foreground/80"
          onClick={() => setExpanded((value) => !value)}
          type="button"
        >
          <ArrowRightLeftIcon aria-hidden className="size-3 shrink-0" />
          <span className="shrink-0">Context handoff</span>
          <span aria-hidden className="text-muted-foreground/80">·</span>
          {from.map((agent) => (
            <AgentLabel agents={agents} instanceId={agent} key={agent} />
          ))}
          {from.length > 0 ? <ArrowRightIcon aria-hidden className="size-3 shrink-0" /> : null}
          <AgentLabel agents={agents} instanceId={handoff.to} />
          {expanded ? (
            <ChevronDownIcon aria-hidden className="size-3 shrink-0" />
          ) : (
            <ChevronRightIcon aria-hidden className="size-3 shrink-0" />
          )}
        </button>
        <span aria-hidden className="h-px flex-1 bg-border/70" />
      </div>

      {expanded ? (
        <p className="mt-2 rounded-md border border-border/50 bg-muted/20 px-3 py-2 text-[12.5px] text-muted-foreground leading-[1.6]">
          {handoffDetail(handoff, agents)}
        </p>
      ) : null}
    </div>
  );
});
