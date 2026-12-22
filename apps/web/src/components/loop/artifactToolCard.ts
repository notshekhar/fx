/**
 * The card an `artifact_create` / `artifact_update` call leaves in the transcript.
 *
 * oren's MCP tools reach the renderer as `oren__<tool>` (core's ACP tool map
 * strips the `mcp__` prefix). Their result is the artifact without its
 * content, as JSON — but each agent's adapter hands that text on its own way:
 * as is, inside a ``` fence, or as the MCP content array stringified. So the
 * result is unwrapped until an object with an `id` turns up, and the call's
 * own arguments fill in whatever the result did not say.
 */
import { isArtifactKind, type ArtifactKind } from "../../loop/artifacts";
import { isRecord, parsedToolOutput } from "./orenToolOutput";
import type { LoopToolEntry } from "./loopEntry";

export const ARTIFACT_CREATE_TOOL = "oren__artifact_create";
export const ARTIFACT_UPDATE_TOOL = "oren__artifact_update";
export const ARTIFACT_LIST_TOOL = "oren__artifact_list";
export const ARTIFACT_READ_TOOL = "oren__artifact_read";

/** Whether a call makes or changes an artifact — drawn as the artifact's card, not a tool line. */
export function isArtifactTool(toolName: string): boolean {
  return toolName === ARTIFACT_CREATE_TOOL || toolName === ARTIFACT_UPDATE_TOOL;
}

/** What an artifact call still being written says about itself: the title and kind it was given. */
export function pendingArtifactOf(tool: LoopToolEntry): { title: string; kind: ArtifactKind | null } {
  const title = typeof tool.args.title === "string" && tool.args.title.trim() ? tool.args.title : "Artifact";
  return { title, kind: isArtifactKind(tool.args.kind) ? tool.args.kind : null };
}

export interface ArtifactToolCard {
  readonly id: string;
  readonly title: string;
  readonly kind: ArtifactKind | null;
  readonly version: number | null;
}

type Fields = Record<string, unknown>;

const FENCE_RE = /^\s*```[\w-]*\n([\s\S]*?)\n?```\s*$/;

/**
 * A bound on unwrapping, not an expected depth. The deepest real shape —
 * `{ content: [{ text: "<json>" }] }`, stringified — takes six steps (each
 * string parsed is one), so this leaves room without recursing forever.
 */
const MAX_UNWRAP_DEPTH = 8;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The first object carrying a string `id`, through fences, strings, arrays and `{ content }`. */
function findArtifactFields(value: unknown, depth = 0): Fields | null {
  if (depth > MAX_UNWRAP_DEPTH || value === null || value === undefined) return null;
  if (typeof value === "string") {
    const text = FENCE_RE.exec(value)?.[1] ?? value;
    return findArtifactFields(parseJson(text), depth + 1);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findArtifactFields(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  const fields = value as Fields;
  if (typeof fields.id === "string") return fields;
  if (typeof fields.text === "string") return findArtifactFields(fields.text, depth + 1);
  if ("content" in fields) return findArtifactFields(fields.content, depth + 1);
  return null;
}

const stringField = (fields: Fields | null, key: string): string | null => {
  const value = fields?.[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
};

/** The card for a settled, successful create/update call; null for anything else. */
export function artifactToolCard(tool: LoopToolEntry): ArtifactToolCard | null {
  if (tool.name !== ARTIFACT_CREATE_TOOL && tool.name !== ARTIFACT_UPDATE_TOOL) return null;
  if (tool.isPartial || tool.isError) return null;
  const result = findArtifactFields(tool.output);
  // An update names its artifact in its arguments, so a result no adapter
  // passed on intact still opens the right one.
  const id = stringField(result, "id") ?? (tool.name === ARTIFACT_UPDATE_TOOL ? stringField(tool.args, "id") : null);
  if (!id) return null;
  const kind = result?.kind ?? tool.args.kind;
  return {
    id,
    title: stringField(result, "title") ?? stringField(tool.args, "title") ?? "Artifact",
    kind: isArtifactKind(kind) ? kind : null,
    version: typeof result?.version === "number" ? result.version : null,
  };
}

/** Whether a call lists or reads artifacts — drawn as artifact chips. */
export function isArtifactLookupTool(toolName: string): boolean {
  return toolName === ARTIFACT_LIST_TOOL || toolName === ARTIFACT_READ_TOOL;
}

/** One artifact a list named: enough to draw its chip and open it. */
export interface ListedArtifact {
  readonly id: string;
  readonly title: string;
  readonly kind: ArtifactKind | null;
  readonly version: number | null;
}

function listedArtifactOf(value: unknown): ListedArtifact | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    title: typeof value.title === "string" && value.title.trim() ? value.title : "Artifact",
    kind: isArtifactKind(value.kind) ? value.kind : null,
    version: typeof value.version === "number" ? value.version : null,
  };
}

/** The artifacts a finished `artifact_list` call found; null when its answer is not a list. */
export function listedArtifactsOf(output: string | undefined): { artifacts: ListedArtifact[]; total: number } | null {
  const value = parsedToolOutput(output);
  if (!isRecord(value) || !Array.isArray(value.artifacts)) return null;
  const artifacts = value.artifacts.map(listedArtifactOf).filter((artifact): artifact is ListedArtifact => artifact !== null);
  return { artifacts, total: typeof value.total === "number" ? value.total : artifacts.length };
}
