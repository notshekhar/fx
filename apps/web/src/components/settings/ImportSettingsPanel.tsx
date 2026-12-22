/**
 * Settings → Import: conversations you had in an agent's own app (Claude
 * Code's CLI, Codex) brought into oren as threads. Each agent lists its own,
 * across every project folder; an imported thread carries on the agent's
 * same conversation, so the next message picks up where it left off.
 */
import { scopeThreadRef } from "@loop/runtime/environment";
import type { ThreadId } from "@loop/contracts";
import { useNavigate } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import { useAgents, type AgentRow } from "../../loop/agents";
import { useImportable, type ImportableSession } from "../../loop/imports";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { waitForThreadInShell } from "../ChatView.logic";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { AgentMark } from "./AgentSettingsPanel";
import { tildePath } from "./folderLabel";
import { ImportProjectDialog } from "./ImportProjectDialog";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";

/** Newest first, grouped by folder in the order each folder first appears. */
function byFolder(sessions: readonly ImportableSession[]): [string, ImportableSession[]][] {
  const groups = new Map<string, ImportableSession[]>();
  for (const session of sessions) {
    const group = groups.get(session.cwd);
    if (group) group.push(session);
    else groups.set(session.cwd, [session]);
  }
  return [...groups];
}

function matches(session: ImportableSession, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || (session.title ?? "").toLowerCase().includes(needle) || session.cwd.toLowerCase().includes(needle);
}

/** Opens an oren thread once the sidebar carries it. */
function useOpenThread() {
  const navigate = useNavigate();
  const environmentId = usePrimaryEnvironmentId();
  return async (threadId: string) => {
    if (!environmentId) return;
    const ref = scopeThreadRef(environmentId, threadId as ThreadId);
    await waitForThreadInShell(ref);
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };
}

function AgentTabs({ agents, selected, onSelect }: { agents: readonly AgentRow[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 px-3 pb-3 sm:px-4" role="tablist" aria-label="Agent">
      {agents.map((agent) => {
        const active = agent.id === selected;
        return (
          <button
            key={agent.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(agent.id)}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-lg border py-1 ps-1 pe-3 text-[12.5px] transition-colors",
              active
                ? "border-border bg-accent text-foreground"
                : "border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <AgentMark id={agent.account?.agentId ?? agent.id} icon={agent.icon} className="size-6 rounded-md" />
            {agent.name}
          </button>
        );
      })}
    </div>
  );
}

function SessionLine({
  session,
  onChoose,
  onOpen,
}: {
  session: ImportableSession;
  onChoose: (session: ImportableSession) => void;
  onOpen: (threadId: string) => void;
}) {
  return (
    <div className="flex items-center gap-4 rounded-lg px-3 py-2 sm:px-4">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-foreground" title={session.title ?? undefined}>
          {session.title || "Untitled conversation"}
        </div>
        {session.updatedAt ? (
          <div className="text-[11.5px] text-muted-foreground/80">{formatRelativeTimeLabel(session.updatedAt)}</div>
        ) : null}
      </div>
      {session.threadId ? (
        <Button size="xs" variant="ghost" onClick={() => onOpen(session.threadId!)}>
          Open
        </Button>
      ) : (
        <Button size="xs" variant="outline" onClick={() => onChoose(session)}>
          Import
        </Button>
      )}
    </div>
  );
}

function SessionList({ agent }: { agent: AgentRow }) {
  const { list, error, loadingMore, loadMore, importSession } = useImportable(agent.id);
  const [query, setQuery] = useState("");
  const openThread = useOpenThread();
  const groups = useMemo(() => byFolder((list?.sessions ?? []).filter((session) => matches(session, query))), [list, query]);

  const [choosing, setChoosing] = useState<ImportableSession | null>(null);

  const onImport = async (session: ImportableSession, project: string) => {
    try {
      const threadId = await importSession(session, project);
      toastManager.add(
        stackedThreadToast({
          type: "success",
          title: `Imported ${session.title || "the conversation"}`,
          actionProps: { children: "Open", onClick: () => void openThread(threadId) },
        }),
      );
    } catch (cause) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Couldn't import it",
          description: cause instanceof Error ? cause.message : String(cause),
        }),
      );
    }
  };

  if (error) return <p className="px-3 py-2 text-[13px] text-destructive sm:px-4">Couldn't ask {agent.name}: {error}</p>;
  if (list === null) {
    return (
      <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
        <Spinner className="size-3.5" /> Asking {agent.name} for its conversations…
      </div>
    );
  }
  if (!list.supported) {
    return <p className="px-3 py-2 text-[13px] text-muted-foreground sm:px-4">{agent.name} can't share its past conversations.</p>;
  }
  if (list.sessions.length === 0) {
    return <p className="px-3 py-2 text-[13px] text-muted-foreground sm:px-4">No conversations yet.</p>;
  }
  return (
    <div className="space-y-6">
      <div className="relative max-w-xs px-3 sm:px-4">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-5.5 size-3.5 -translate-y-1/2 text-muted-foreground/80 sm:left-6.5" />
        <Input
          aria-label="Filter conversations"
          className="ps-7"
          placeholder="Filter by title or folder"
          size="sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {groups.length === 0 ? <p className="px-3 text-[13px] text-muted-foreground sm:px-4">No match.</p> : null}
      {groups.map(([folder, sessions]) => (
        <div key={folder} className="space-y-1">
          <div className="flex items-baseline gap-2 px-3 sm:px-4">
            <h3 className="truncate font-mono text-[12.5px] font-medium text-foreground" title={folder}>
              {tildePath(folder)}
            </h3>
            <span className="text-[12px] text-muted-foreground/80">{sessions.length}</span>
          </div>
          <div className="divide-y divide-border/50">
            {sessions.map((session) => (
              <SessionLine key={session.sessionId} session={session} onChoose={setChoosing} onOpen={(id) => void openThread(id)} />
            ))}
          </div>
        </div>
      ))}
      <ImportProjectDialog session={choosing} onImport={onImport} onClose={() => setChoosing(null)} />
      {list.nextCursor ? (
        <div className="px-3 sm:px-4">
          <Button size="xs" variant="ghost" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? <Spinner className="size-3" /> : null}
            Load older conversations
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function ImportSettingsPanel() {
  const { agents } = useAgents();
  const usable = useMemo(() => (agents ?? []).filter((agent) => agent.enabled), [agents]);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = usable.find((agent) => agent.id === picked) ?? usable[0];

  return (
    <SettingsPageContainer>
      <SettingsSection id="import" title="Import">
        <p className="max-w-xl px-3 pb-3 text-[13px] leading-[1.45] text-muted-foreground/80 sm:px-4">
          Bring in a conversation you had in an agent's own app. It becomes an oren thread in its project, and your next
          message continues the same conversation.
        </p>
        {agents === null ? (
          <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
            <Spinner className="size-3.5" /> Loading agents…
          </div>
        ) : !selected ? (
          <p className="px-3 py-2 text-[13px] text-muted-foreground sm:px-4">No agent is installed and on.</p>
        ) : (
          <>
            <AgentTabs agents={usable} selected={selected.id} onSelect={setPicked} />
            <SessionList key={selected.id} agent={selected} />
          </>
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
