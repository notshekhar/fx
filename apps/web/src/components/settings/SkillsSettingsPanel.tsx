/**
 * Settings → Skills: which skills each agent gets.
 *
 * fx's own skills (a folder with a SKILL.md in `~/.fx/skills`) can go to
 * every agent, so each row has a switch per agent. An agent's own skills
 * (its user folder) belong to that agent alone and have one switch. A
 * change reaches the agent's next session; fx restarts an idle agent so
 * that is the next message.
 */
import { Effect } from "effect";
import { FolderOpenIcon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { openInEditor } from "../../loop/handlers/editors";
import { useSkills, type SkillRow, type SkillsView } from "../../loop/skills";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { reportSettingsError } from "./settingsErrors";

type Agents = SkillsView["agents"];
type SetSkill = (agentId: string, id: string, enabled: boolean) => Promise<void>;

/** A folder as people write it: the home part as `~`. */
function tildePath(path: string): string {
  return path.replace(/^\/(?:Users|home)\/[^/]+/, "~");
}

function matches(row: SkillRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || row.name.toLowerCase().includes(needle) || row.description.toLowerCase().includes(needle);
}

/** One agent's switch for one skill; named for the agent when the row has several. */
function AgentSwitch({
  row,
  agentId,
  label,
  onSet,
}: {
  row: SkillRow;
  agentId: string;
  label: string | null;
  onSet: SetSkill;
}) {
  const [busy, setBusy] = useState(false);
  const enabled = row.agents.find((agent) => agent.agentId === agentId)?.enabled ?? false;
  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      await onSet(agentId, row.id, next);
    } catch (cause) {
      reportSettingsError(`Couldn't change ${row.name}`, cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-muted-foreground">
      {label ? <span className={enabled ? "text-foreground/80" : undefined}>{label}</span> : null}
      <Switch
        aria-label={`${row.name} for ${label ?? agentId}`}
        checked={enabled}
        disabled={busy}
        onCheckedChange={(checked) => void toggle(Boolean(checked))}
      />
    </label>
  );
}

function SkillLine({ row, agents, onSet }: { row: SkillRow; agents: Agents; onSet: SetSkill }) {
  const many = row.agents.length > 1;
  const off = row.agents.every((agent) => !agent.enabled);
  return (
    <div className="flex items-start gap-4 rounded-lg px-3 py-2.5 sm:px-4" data-skill={row.id}>
      <div className="min-w-0 flex-1">
        <div className="flex min-h-5 items-center gap-2">
          <h3 className={`truncate font-mono text-[13px] font-medium ${off ? "text-muted-foreground" : "text-foreground"}`}>
            {row.name}
          </h3>
          {row.source === "project" ? <span className="text-[11px] text-muted-foreground/70">project</span> : null}
        </div>
        {row.description ? (
          <p className="line-clamp-1 text-[12.5px] leading-[1.45] text-muted-foreground" title={row.description}>
            {row.description}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-4 pt-0.5">
        {row.agents.map(({ agentId }) => (
          <AgentSwitch
            key={agentId}
            agentId={agentId}
            label={many ? (agents.find((agent) => agent.id === agentId)?.name ?? agentId) : null}
            row={row}
            onSet={onSet}
          />
        ))}
      </div>
    </div>
  );
}

function SkillGroup({
  title,
  note,
  rows,
  empty,
  agents,
  onSet,
}: {
  title: string;
  note?: string;
  rows: readonly SkillRow[];
  empty: string;
  agents: Agents;
  onSet: SetSkill;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline gap-2 px-3 sm:px-4">
        <h3 className="text-[13px] font-medium text-foreground">{title}</h3>
        <span className="text-[12px] text-muted-foreground/70">{rows.length}</span>
        {note ? <span className="truncate font-mono text-[11.5px] text-muted-foreground/60">{note}</span> : null}
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-1.5 text-[12.5px] text-muted-foreground sm:px-4">{empty}</p>
      ) : (
        <div className="divide-y divide-border/50">
          {rows.map((row) => (
            <SkillLine key={`${row.owner}:${row.id}`} agents={agents} row={row} onSet={onSet} />
          ))}
        </div>
      )}
    </div>
  );
}

function openFolder(folder: string) {
  void Effect.runPromise(openInEditor({ cwd: folder, editor: "file-manager" })).catch((cause: unknown) =>
    reportSettingsError("Couldn't open the skills folder", cause),
  );
}

function SkillGroups({ view, query, onSet }: { view: SkillsView; query: string; onSet: SetSkill }) {
  const shown = view.skills.filter((row) => matches(row, query));
  const fxRows = shown.filter((row) => row.owner === "fx");
  return (
    <div className="space-y-8">
      <SkillGroup
        agents={view.agents}
        empty="None yet. Put a folder with a SKILL.md in it here, and every agent you leave it on for gets it."
        note={tildePath(view.folder)}
        rows={fxRows}
        title="fx skills"
        onSet={onSet}
      />
      {view.agents.map((agent) => (
        <SkillGroup
          key={agent.id}
          agents={view.agents}
          empty={query ? "No match." : "No skills in its own folder."}
          rows={shown.filter((row) => row.owner === agent.id)}
          title={agent.name}
          onSet={onSet}
        />
      ))}
    </div>
  );
}

export function SkillsSettingsPanel() {
  const { view, error, set } = useSkills();
  const [query, setQuery] = useState("");
  const total = useMemo(() => view?.skills.length ?? 0, [view]);

  return (
    <SettingsPageContainer>
      <SettingsSection
        id="skills"
        title="Skills"
        headerAction={
          view ? (
            <Button size="xs" variant="ghost" onClick={() => openFolder(view.folder)}>
              <FolderOpenIcon className="size-3.5" />
              Open fx skills folder
            </Button>
          ) : null
        }
      >
        <p className="max-w-xl px-3 pb-1 text-[13px] leading-[1.45] text-muted-foreground/80 sm:px-4">
          Choose which skills each agent gets. fx skills can go to every agent; an agent's own skills come
          from its folder. Changes apply to the agent's next message.
        </p>
        {total > 8 ? (
          <div className="relative max-w-xs px-3 pb-2 sm:px-4">
            <SearchIcon className="pointer-events-none absolute top-[calc(50%-4px)] left-5.5 size-3.5 -translate-y-1/2 text-muted-foreground/60 sm:left-6.5" />
            <Input
              aria-label="Filter skills"
              className="ps-7"
              placeholder="Filter skills"
              size="sm"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        ) : null}
        {error ? (
          <p className="px-3 py-2 text-[13px] text-destructive sm:px-4">Couldn't read the skills: {error}</p>
        ) : view === null ? (
          <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
            <Spinner className="size-3.5" /> Looking for skills…
          </div>
        ) : (
          <SkillGroups query={query} view={view} onSet={set} />
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
