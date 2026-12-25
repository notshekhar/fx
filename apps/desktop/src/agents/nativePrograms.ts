/**
 * The programs oren fetches for its built-in agents (nativeProgram.ts), and
 * which agents run them: only one on the adapter bundled with oren. An update
 * from the ACP registry brings its own program, and leaves oren's unused.
 */
import type { Settings } from "../store/settings.js";
import { NativeProgram, type OnProgress, type NativeProgramOptions, type ProgramSpec } from "./nativeProgram.js";
import { agentSpec, listAgents, type AgentSpec } from "./registry.js";

/** The Rust target triple each Codex package is built for, as codex's own wrapper names them. */
const CODEX_TRIPLES: Readonly<Record<string, string>> = {
  "darwin-arm64": "aarch64-apple-darwin",
  "darwin-x64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-musl",
  "linux-x64": "x86_64-unknown-linux-musl",
};

export const CODEX_PROGRAM: ProgramSpec = {
  label: "Codex",
  folder: "codex-native",
  adapter: "@agentclientprotocol/codex-acp",
  wrapper: "@openai/codex",
  variable: "CODEX_PATH",
  pinned: (platform, pins) => {
    const installedAs = `@openai/codex-${platform}`;
    // An alias: every platform is a version of `@openai/codex` itself (`0.178.0-darwin-arm64`).
    const version = /^npm:@openai\/codex@(.+)$/.exec(pins[installedAs] ?? "")?.[1];
    const triple = CODEX_TRIPLES[platform];
    return version && triple ? { name: "@openai/codex", version, installedAs, binary: `vendor/${triple}/bin/codex` } : undefined;
  },
};

export const CLAUDE_PROGRAM: ProgramSpec = {
  label: "Claude Code",
  folder: "claude-native",
  adapter: "@agentclientprotocol/claude-agent-acp",
  wrapper: "@anthropic-ai/claude-agent-sdk",
  variable: "CLAUDE_CODE_EXECUTABLE",
  pinned: (platform, pins) => {
    // Linux also has `-musl` builds; Electron itself needs glibc, so oren never runs where they are wanted.
    const name = `@anthropic-ai/claude-agent-sdk-${platform}`;
    const version = pins[name];
    return version ? { name, version, installedAs: name, binary: "claude" } : undefined;
  },
};

export interface NativeProgramsOptions extends NativeProgramOptions {
  readonly settings: Settings;
  /** The person's own environment: a program they name there is the one that runs. */
  readonly personEnv: () => NodeJS.ProcessEnv;
}

export class NativePrograms {
  readonly #settings: Settings;
  readonly #personEnv: () => NodeJS.ProcessEnv;
  readonly #programs: readonly NativeProgram[];

  constructor({ settings, personEnv, ...options }: NativeProgramsOptions) {
    this.#settings = settings;
    this.#personEnv = personEnv;
    this.#programs = [CODEX_PROGRAM, CLAUDE_PROGRAM].map((spec) => new NativeProgram(spec, options));
  }

  /** What the agent's environment needs to find its program. */
  env(agentId: string): Record<string, string> {
    return this.#programOf(agentId)?.env() ?? {};
  }

  /** Whether starting the agent downloads its program first. */
  isMissing(agentId: string): boolean {
    return this.#programOf(agentId)?.isMissing() ?? false;
  }

  /** Resolves once the agent's program is in place. */
  async ready(agentId: string, onProgress?: OnProgress): Promise<void> {
    await this.#programOf(agentId)?.ready(onProgress);
  }

  /** Deletes the programs no agent runs any more. */
  removeUnused(): void {
    const agents = listAgents(this.#settings);
    for (const program of this.#programs) {
      if (!agents.some((agent) => runs(agent, program))) program.remove();
    }
  }

  #programOf(agentId: string): NativeProgram | undefined {
    const agent = agentSpec(this.#settings, agentId);
    const program = this.#programs.find((candidate) => runs(agent, candidate));
    return program && !this.#personEnv()[program.spec.variable] ? program : undefined;
  }
}

function runs(agent: AgentSpec, program: NativeProgram): boolean {
  return agent.adapter === program.spec.adapter && !agent.installed;
}
