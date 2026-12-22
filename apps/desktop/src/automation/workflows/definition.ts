/**
 * A workflow's definition: oren's equivalent of t3code's workflow scripts.
 *
 * t3code runs TypeScript (Effect) scripts that replay from checkpoints. oren
 * keeps the same idea — durable stages, agent steps that run as threads,
 * approvals that wait for you — as a JSON list of stages, so a run can be
 * stored as plain state and resumed after a restart without running code.
 *
 * ```json
 * { "name": "release", "title": "Release {{payload.name}}",
 *   "stages": [
 *     { "id": "notes", "type": "agent", "prompt": "Write release notes for {{payload.name}}" },
 *     { "id": "ship", "type": "approval", "title": "Ship {{payload.name}}?", "choices": ["Ship", "Hold"], "continueOn": ["Ship"] },
 *     { "id": "release", "type": "agent", "thread": "notes", "prompt": "Ship it. Notes: {{stages.notes.output}}" } ] }
 * ```
 */

export interface AgentStage {
  readonly id: string;
  readonly type: "agent";
  readonly prompt: string;
  /** `<agent>/<model>`; the workflow's, else Claude Code's default. */
  readonly model?: string;
  /** The folder it works in; the workflow's, else the home folder. */
  readonly cwd?: string;
  /** Continue in an earlier agent stage's thread instead of a new one. */
  readonly thread?: string;
}

export interface ApprovalStage {
  readonly id: string;
  readonly type: "approval";
  readonly title: string;
  readonly choices: readonly string[];
  /** Choices that let the run go on; any other stops it. Every choice when absent. */
  readonly continueOn?: readonly string[];
}

export type Stage = AgentStage | ApprovalStage;

export interface WorkflowDefinition {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly model?: string;
  readonly cwd?: string;
  readonly stages: readonly Stage[];
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Reads a definition, or says plainly what is wrong with it. */
export function parseDefinition(input: unknown): WorkflowDefinition {
  const raw = typeof input === "string" ? parseJson(input) : input;
  if (!isObject(raw)) throw new Error("A workflow is a JSON object with a name and stages.");
  const name = text(raw, "name", "workflow");
  if (!NAME.test(name)) throw new Error("name may use letters, digits, -, _ and . only.");
  if (!Array.isArray(raw["stages"]) || raw["stages"].length === 0) throw new Error("stages must be a non-empty list.");
  const stages = raw["stages"].map((stage, index) => parseStage(stage, index));
  checkStageIds(stages);
  return {
    name,
    stages,
    ...optionalText(raw, "title"),
    ...optionalText(raw, "description"),
    ...optionalText(raw, "model"),
    ...optionalText(raw, "cwd"),
  };
}

function parseJson(source: string): unknown {
  try {
    return JSON.parse(source) as unknown;
  } catch (error) {
    throw new Error(`Not valid JSON: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

function parseStage(raw: unknown, index: number): Stage {
  const where = `stage ${index + 1}`;
  if (!isObject(raw)) throw new Error(`${where} must be an object.`);
  const id = text(raw, "id", where);
  if (raw["type"] === "agent") {
    return {
      id,
      type: "agent",
      prompt: text(raw, "prompt", where),
      ...optionalText(raw, "model"),
      ...optionalText(raw, "cwd"),
      ...optionalText(raw, "thread"),
    };
  }
  if (raw["type"] === "approval") {
    const choices = stringList(raw["choices"]);
    if (!choices || choices.length === 0) throw new Error(`${where}: choices must be a non-empty list of strings.`);
    const continueOn = raw["continueOn"] === undefined ? undefined : stringList(raw["continueOn"]);
    if (continueOn === null) throw new Error(`${where}: continueOn must be a list of strings.`);
    if (continueOn?.some((choice) => !choices.includes(choice))) throw new Error(`${where}: continueOn names a choice that isn't offered.`);
    return { id, type: "approval", title: text(raw, "title", where), choices, ...(continueOn ? { continueOn } : {}) };
  }
  throw new Error(`${where}: type must be "agent" or "approval".`);
}

function checkStageIds(stages: readonly Stage[]): void {
  const seen = new Map<string, Stage>();
  for (const stage of stages) {
    if (seen.has(stage.id)) throw new Error(`Two stages are called "${stage.id}".`);
    if (stage.type === "agent" && stage.thread !== undefined && seen.get(stage.thread)?.type !== "agent") {
      throw new Error(`Stage "${stage.id}" continues the thread of "${stage.thread}", which must be an earlier agent stage.`);
    }
    seen.set(stage.id, stage);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(raw: Record<string, unknown>, key: string, where: string): string {
  const value = raw[key];
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${where}: ${key} is required.`);
  return value.trim();
}

function optionalText<K extends string>(raw: Record<string, unknown>, key: K): Partial<Record<K, string>> {
  const value = raw[key];
  return typeof value === "string" && value.trim() !== "" ? ({ [key]: value.trim() } as Record<K, string>) : {};
}

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim() !== "")
    ? value.map((item: string) => item.trim())
    : null;
}

/** What `{{payload.x}}` and `{{stages.<id>.output}}` read. */
export interface TemplateScope {
  readonly payload: unknown;
  readonly stages: Readonly<Record<string, { output?: string; answer?: { choice: string; reason?: string } }>>;
}

/** Fills `{{...}}` placeholders from the run; a missing value becomes empty text. */
export function fillTemplate(template: string, scope: TemplateScope): string {
  return template.replace(/\{\{([^{}]*)\}\}/g, (_match, raw: string) => {
    let current: unknown = scope;
    for (const segment of raw.trim().split(".")) {
      if (!isObject(current) || !Object.hasOwn(current, segment)) return "";
      current = current[segment];
    }
    if (current === undefined || current === null) return "";
    return typeof current === "string" ? current : JSON.stringify(current);
  });
}
