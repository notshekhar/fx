import type { ProviderDriverKind, ServerProvider } from "@loop/contracts";
import type { ComposerTrigger } from "../../../composer-logic";
import type { useComposerPathSearch } from "../../../lib/composerPathSearchState";
import { basenameOfPath } from "../../../pierre-icons";
import { formatProviderSkillDisplayName } from "../../../providerSkillPresentation";
import { searchProviderSkills } from "../../../providerSkillSearch";
import type { ComposerCommandItem } from "../ComposerCommandMenu";
import type { ContextMention } from "../composerContextMentions";
import { searchSlashCommandItems } from "../composerSlashCommandSearch";

type PathEntries = ReturnType<typeof useComposerPathSearch>["entries"];

/** The rows of the menu a `/`, `@`, `#` or `$` in the prompt opens. */
export function commandMenuItems(input: {
  trigger: ComposerTrigger | null;
  contextMentions: ReadonlyArray<ContextMention>;
  pathEntries: PathEntries;
  provider: ProviderDriverKind;
  providerStatus: ServerProvider | null;
}): ComposerCommandItem[] {
  const { trigger, provider, providerStatus } = input;
  switch (trigger?.kind) {
    case "pull-request":
      return contextItems(input.contextMentions);
    case "path":
      return [...contextItems(input.contextMentions), ...pathItems(input.pathEntries)];
    case "slash-command":
      return slashCommandItems(trigger.query, provider, providerStatus);
    case "skill":
      return skillItems(trigger.query, provider, providerStatus);
    default:
      return [];
  }
}

function contextItems(mentions: ReadonlyArray<ContextMention>): ComposerCommandItem[] {
  return mentions.map((item) => ({ ...item, type: "context" as const }));
}

function pathItems(entries: PathEntries): ComposerCommandItem[] {
  return entries.map((entry) => ({
    id: `path:${entry.kind}:${entry.path}`,
    type: "path" as const,
    path: entry.path,
    pathKind: entry.kind,
    label: basenameOfPath(entry.path),
    description: entry.path.slice(0, Math.max(0, entry.path.lastIndexOf("/"))),
  }));
}

const BUILT_IN_SLASH_COMMANDS = [
  {
    id: "slash:model",
    type: "slash-command",
    command: "model",
    label: "/model",
    description: "Switch response model for this thread",
  },
  {
    // `/clear` and `/new` are one command here: both mean "start a fresh
    // session", and a thread IS the session. Nothing is destroyed — the
    // conversation you were in stays in the sidebar.
    id: "slash:clear",
    type: "slash-command",
    command: "clear",
    label: "/clear",
    description: "Start a new thread in this project",
  },
  {
    id: "slash:attach",
    type: "slash-command",
    command: "attach",
    label: "/attach",
    description: "Attach files or images from Finder",
  },
  {
    // Answered by oren core, for any agent: continuation turns until the
    // agent says the goal is met (t3code's /goal).
    id: "slash:goal",
    type: "slash-command",
    command: "goal",
    label: "/goal",
    description: "Keep the agent working until a goal is met",
  },
] satisfies ReadonlyArray<Extract<ComposerCommandItem, { type: "slash-command" }>>;

function slashCommandItems(
  triggerQuery: string,
  provider: ProviderDriverKind,
  providerStatus: ServerProvider | null,
): ComposerCommandItem[] {
  const providerCommands = (providerStatus?.slashCommands ?? []).map((command) => ({
    id: `provider-slash-command:${provider}:${command.name}`,
    type: "provider-slash-command" as const,
    provider,
    command,
    label: `/${command.name}`,
    description: command.description ?? command.input?.hint ?? "Run provider command",
  }));
  const items = [...BUILT_IN_SLASH_COMMANDS, ...providerCommands];
  const query = triggerQuery.trim().toLowerCase();
  return query ? searchSlashCommandItems(items, query) : items;
}

function skillItems(
  query: string,
  provider: ProviderDriverKind,
  providerStatus: ServerProvider | null,
): ComposerCommandItem[] {
  return searchProviderSkills(providerStatus?.skills ?? [], query).map((skill) => ({
    id: `skill:${provider}:${skill.name}`,
    type: "skill" as const,
    provider,
    skill,
    label: formatProviderSkillDisplayName(skill),
    description:
      skill.shortDescription ??
      skill.description ??
      (skill.scope ? `${skill.scope} skill` : "Run provider skill"),
  }));
}
