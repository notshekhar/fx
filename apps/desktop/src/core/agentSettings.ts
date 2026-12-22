/**
 * Agent-level settings oren offers — compaction, for now — and how each one
 * reaches its agent.
 *
 * Each agent takes them its own way (both read in the adapters' source,
 * 2026-12-18):
 *
 * - Claude Code: `_meta.claudeCode.options.settings` when a session opens,
 *   the SDK's flag-settings layer (`autoCompactEnabled`, `idleCompaction`).
 *   A change applies to sessions opened after it.
 * - Codex: `CODEX_CONFIG`, JSON read once when its adapter starts, passed to
 *   every thread as Codex config. Codex has no off switch for compaction,
 *   only a token limit, so "off" is a limit no context reaches. A change
 *   applies the next time the adapter starts.
 *
 * Settings → Skills reaches agents the same two ways (skills/index.ts).
 */
import type { SessionMeta } from "../acp/connection.js";
import { OREN_SERVER_NAME } from "../mcp/host.js";
import type { AgentSkillSetup } from "../skills/index.js";
import type { Settings } from "../store/settings.js";

export interface AgentSetting {
  readonly key: string;
  /** The agent the setting belongs to; its adapter restarts to apply it. */
  readonly agentId: string;
  readonly label: string;
  readonly description: string;
  readonly defaultValue: boolean;
}

export const AGENT_SETTINGS: readonly AgentSetting[] = [
  {
    key: "claude.autoCompact",
    agentId: "claude-code",
    label: "Claude Code: compact automatically",
    description: "Summarise the conversation when its context fills, instead of stopping.",
    defaultValue: true,
  },
  {
    key: "claude.idleCompaction",
    agentId: "claude-code",
    label: "Claude Code: compact while idle",
    description: "Compact a long conversation before its prompt cache expires, so the next message is cheaper.",
    defaultValue: true,
  },
  {
    key: "codex.autoCompact",
    agentId: "codex-cli",
    label: "Codex: compact automatically",
    description: "Summarise the conversation when its context fills. Applies the next time Codex starts.",
    defaultValue: true,
  },
];

/** A token limit no context window reaches: Codex's compaction, switched off. */
const CODEX_NEVER_COMPACT = 1_000_000_000;

export function settingValue(settings: Settings, key: string): boolean {
  const setting = AGENT_SETTINGS.find((candidate) => candidate.key === key);
  if (!setting) throw new Error(`Unknown setting: ${key}`);
  return settings.get<boolean>(`setting.${key}`) ?? setting.defaultValue;
}

export function setSetting(settings: Settings, key: string, value: boolean): AgentSetting {
  const setting = AGENT_SETTINGS.find((candidate) => candidate.key === key);
  if (!setting) throw new Error(`Unknown setting: ${key}`);
  settings.set(`setting.${key}`, value);
  return setting;
}

/**
 * Whether the agent compacts on its own as its context fills: the setting for
 * the two oren can switch, known defaults for opencode and Grok, and undefined
 * for an agent oren doesn't know about.
 */
export function compactsAutomatically(kind: string, settings: Settings): boolean | undefined {
  if (kind === "claude-code") return settingValue(settings, "claude.autoCompact");
  if (kind === "codex-cli") return settingValue(settings, "codex.autoCompact");
  return kind === "opencode" || kind === "grok-build" ? true : undefined;
}

/** What a session of `agentId` is opened with; `skills` is what Settings → Skills gives it. */
export function sessionMetaFor(agentId: string, settings: Settings, skills?: AgentSkillSetup): SessionMeta | undefined {
  if (agentId === "codex-cli") return skills?.orenFolder ? { additionalRoots: [skills.orenFolder] } : undefined;
  if (agentId !== "claude-code") return undefined;
  return {
    claudeCode: {
      options: {
        // oren's own tools (UI guide, artifacts, subthreads, settings) don't ask
        // for permission: a Claude Code rule naming a server allows its tools.
        allowedTools: [`mcp__${OREN_SERVER_NAME}`],
        // oren's skills folder is a plugin; oren owns MCP, so it brings none.
        ...(skills?.orenFolder ? { plugins: [{ type: "local", path: skills.orenFolder, skipMcpDiscovery: true }] } : {}),
        settings: {
          autoCompactEnabled: settingValue(settings, "claude.autoCompact"),
          idleCompaction: settingValue(settings, "claude.idleCompaction"),
          ...(skills?.off.length ? { skillOverrides: Object.fromEntries(skills.off.map((name) => [name, "off"])) } : {}),
        },
      },
    },
  };
}

/** Extra environment for `agentId`'s adapter; `skills` is what Settings → Skills gives it. */
export function launchEnvFor(agentId: string, settings: Settings, skills?: AgentSkillSetup): NodeJS.ProcessEnv {
  // Recent Claude models default `thinking.display` to "omitted": the stream
  // carries signature-only thinking blocks with no text, so the reasoning
  // never reached the transcript (measured: zero `agent_thought_chunk`s on a
  // high-effort turn). "summarized" makes the adapter stream it.
  if (agentId === "claude-code") return { CLAUDE_CODE_THINKING_DISPLAY: "summarized" };
  if (agentId !== "codex-cli") return {};
  const config = {
    ...(settingValue(settings, "codex.autoCompact") ? {} : { model_auto_compact_token_limit: CODEX_NEVER_COMPACT }),
    ...(skills?.off.length ? { skills: { config: skills.off.map((name) => ({ name, enabled: false })) } } : {}),
  };
  return Object.keys(config).length > 0 ? { CODEX_CONFIG: JSON.stringify(config) } : {};
}
