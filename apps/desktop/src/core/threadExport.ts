/**
 * A thread as a Markdown file in Downloads: the conversation as you read it
 * — your messages, the agents' replies, and each tool call folded into a
 * `<details>` block so the file stays readable but nothing is lost.
 *
 * Thinking is left out: it is the agent's scratch work, not the conversation,
 * and on a long thread it would bury the replies.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { ToolPart, TranscriptMessage, TranscriptPart } from "@oren/transcript";

/** A tool's input or output beyond this is cut: a 2 MB file read is not worth keeping twice. */
const TOOL_TEXT_LIMIT = 4_000;
/** Longest file name slug; macOS allows 255 bytes, and a sentence-long title reads badly as a name. */
const SLUG_LIMIT = 60;

export interface ThreadExportInput {
  readonly title: string;
  readonly cwd: string;
  readonly messages: readonly TranscriptMessage[];
  /** An agent's display name ("Claude Code") from its id; the id itself when unknown. */
  readonly agentName?: (agentId: string) => string | undefined;
}

/** Writes the thread into `dir` under a name no other file there has; returns its path. */
export async function exportThread(dir: string, thread: ThreadExportInput): Promise<string> {
  await mkdir(dir, { recursive: true });
  const path = freePath(dir, slugOf(thread.title));
  await writeFile(path, threadMarkdown(thread), "utf8");
  return path;
}

export function threadMarkdown(thread: ThreadExportInput): string {
  const header = [`# ${thread.title}`, "", `_${thread.cwd} · ${dayOf(thread.messages[0]?.metadata.createdAt)}_`];
  const body = thread.messages.map((message) => messageMarkdown(message, thread.agentName)).filter((block) => block !== "");
  return [header.join("\n"), ...body].join("\n\n---\n\n") + "\n";
}

function messageMarkdown(message: TranscriptMessage, agentName: ThreadExportInput["agentName"]): string {
  const parts = message.parts.map(partMarkdown).filter((text) => text !== "");
  if (parts.length === 0) return "";
  return [`## ${speakerOf(message, agentName)}`, ...parts].join("\n\n");
}

function speakerOf(message: TranscriptMessage, agentName: ThreadExportInput["agentName"]): string {
  if (message.role === "user") return "You";
  if (message.role === "system") return "Note";
  const agent = message.metadata.agent;
  return agent ? (agentName?.(agent) ?? agent) : "Agent";
}

function partMarkdown(part: TranscriptPart): string {
  switch (part.type) {
    case "text":
      return part.text.trim();
    case "reasoning":
      return "";
    case "file":
      return part.url.startsWith("data:") ? `_[${part.mediaType} attached]_` : `![attachment](${part.url})`;
    case "data-compaction":
      return part.data.running ? "" : "_Conversation compacted._";
    case "data-error":
      return `> **Error:** ${part.data.message}`;
    case "data-branch-summary":
    case "data-recap":
      return "summary" in part.data ? part.data.summary : part.data.text;
    case "data-terminal":
      return `\`$ ${part.data.command}\``;
    case "data-team":
      return teamMarkdown(part.data);
    default:
      return isToolPart(part) ? toolMarkdown(part) : "";
  }
}

function teamMarkdown(data: { text?: string; mail?: readonly { from: { title: string }; text: string }[] }): string {
  if (data.text) return data.text.trim();
  return (data.mail ?? []).map((mail) => `> **${mail.from.title}:** ${mail.text}`).join("\n\n");
}

function isToolPart(part: TranscriptPart): part is ToolPart {
  return part.type.startsWith("tool-");
}

function toolMarkdown(part: ToolPart): string {
  const output = part.state === "output-error" ? part.errorText : part.output;
  const sections = [
    `<details>\n<summary>${escapeHtml(part.toolName)}${summaryOf(part.input)}</summary>\n`,
    fenced("input", part.input),
    fenced(part.state === "output-error" ? "error" : "output", output),
    "</details>",
  ];
  return sections.filter((section) => section !== "").join("\n");
}

/** The command or path a tool ran on, for its one-line summary. */
function summaryOf(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const record = input as Record<string, unknown>;
  const hint = [record["command"], record["file_path"], record["path"], record["pattern"], record["url"]].find(
    (value): value is string => typeof value === "string" && value !== "",
  );
  return hint ? ` — <code>${escapeHtml(firstLine(hint).slice(0, 120))}</code>` : "";
}

function fenced(label: string, value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  const cut = text.length > TOOL_TEXT_LIMIT ? `${text.slice(0, TOOL_TEXT_LIMIT)}\n… (${text.length - TOOL_TEXT_LIMIT} more characters)` : text;
  // A fence one backtick longer than any run inside, so output holding ``` can't close it.
  const longestRun = Math.max(2, ...(cut.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longestRun + 1);
  return `**${label}**\n\n${fence}\n${cut}\n${fence}\n`;
}

function firstLine(text: string): string {
  return text.split("\n").find((line) => line.trim() !== "")?.trim() ?? "";
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function dayOf(epochMs: number | undefined): string {
  return new Date(epochMs ?? Date.now()).toISOString().slice(0, 10);
}

export function slugOf(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_LIMIT)
    .replace(/-+$/, "");
  return slug || "thread";
}

/** `name.md`, or `name-2.md`, `name-3.md`… — never over a file already there. */
function freePath(dir: string, name: string): string {
  for (let n = 1; ; n += 1) {
    const path = join(dir, n === 1 ? `${name}.md` : `${name}-${n}.md`);
    if (!existsSync(path)) return path;
  }
}
