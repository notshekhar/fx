/**
 * Where an agent's generated images land, for agents that write them to disk
 * and say nothing about them over ACP.
 *
 * Antigravity's `generate_image` ends with no content and no output: the
 * image is only written to `<GEMINI_HOME>/antigravity-cli/brain/<session>/
 * <ImageName>_<epoch ms>.<ext>` — under the ROOT session even when a subagent
 * made it (measured with antigravity 1.5.32, 2026-12-20). Its reply then links
 * the file. Finding the file is what lets the call's row show the picture.
 */
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { TranscriptMessage, TranscriptPart } from "@oren/transcript";

/** The image a call named `imageName` saved, made no earlier than `since` (epoch ms). */
export type ImageFinder = (imageName: string, since: number) => string | undefined;

/** The agent kinds whose generated images oren knows where to find. */
const FINDERS: Readonly<Record<string, (env: NodeJS.ProcessEnv, acpSessionId: string) => ImageFinder>> = {
  "antigravity-acp": antigravityImageFinder,
};

/**
 * Antigravity stamps the file name with the save time, which can trail the
 * call's start by a little clock skew but never precede it by much.
 */
const CLOCK_SLACK_MS = 5_000;

/** Image files oren shows, by extension. */
const IMAGE_FILE = /^(.+)_(\d{10,})\.(png|jpe?g|webp|gif)$/i;

export function imageFinderFor(kind: string, env: NodeJS.ProcessEnv, acpSessionId: string): ImageFinder | undefined {
  return FINDERS[kind]?.(env, acpSessionId);
}

export function antigravityImageFinder(env: NodeJS.ProcessEnv, acpSessionId: string): ImageFinder {
  const home = env["GEMINI_HOME"] || join(env["HOME"] || homedir(), ".gemini");
  const folder = join(home, "antigravity-cli", "brain", acpSessionId);
  return (imageName, since) => newestImage(folder, imageName, since - CLOCK_SLACK_MS);
}

function newestImage(folder: string, imageName: string, notBefore: number): string | undefined {
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return undefined;
  }
  let best: { name: string; savedAt: number } | undefined;
  for (const name of names) {
    const match = IMAGE_FILE.exec(name);
    if (!match || match[1] !== imageName) continue;
    const savedAt = Number(match[2]);
    if (savedAt >= notBefore && (!best || savedAt > best.savedAt)) best = { name, savedAt };
  }
  return best ? join(folder, best.name) : undefined;
}

/** The tool an agent generates images with, which may save its image without reporting it. */
export const IMAGE_TOOL = "generate_image";

type ToolPartOf = Extract<TranscriptPart, { toolName: string }>;

/**
 * A thread's image calls that ended with no output, given the path of the
 * image each saved: threads from before oren looked for the file (the call is
 * stored with an empty output) show their picture too.
 */
export function withSavedImages(messages: readonly TranscriptMessage[], find: ImageFinder): TranscriptMessage[] {
  return messages.map((message) => {
    let found = false;
    const parts = message.parts.map((part) => {
      const path = missingImagePath(part, find);
      if (!path) return part;
      found = true;
      return { ...part, output: path };
    });
    return found ? { ...message, parts } : message;
  });
}

function missingImagePath(part: TranscriptPart, find: ImageFinder): string | undefined {
  if (!("toolName" in part) || part.toolName !== IMAGE_TOOL) return undefined;
  const tool = part as ToolPartOf;
  if (tool.state !== "output-available" || tool.output) return undefined;
  const imageName = (tool.input as { ImageName?: unknown } | undefined)?.ImageName;
  return typeof imageName === "string" ? find(imageName, tool.clock?.start ?? 0) : undefined;
}
