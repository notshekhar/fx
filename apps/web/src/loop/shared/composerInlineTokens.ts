import { findContextLinks } from "@loop/transcript";

export type ComposerInlineToken =
  | {
      /**
       * A thread, project, model or pull request referenced with `@` or `#`:
       * an `oren-context://` link (packages/transcript context-links.ts).
       * `value` is the link's href.
       */
      readonly type: "context";
      readonly value: string;
      readonly label: string;
      readonly source: string;
      readonly start: number;
      readonly end: number;
    }
  | {
      readonly type: "mention";
      readonly value: string;
      readonly source: string;
      readonly start: number;
      readonly end: number;
    }
  | {
      readonly type: "skill";
      readonly value: string;
      readonly source: string;
      readonly start: number;
      readonly end: number;
    }
  | {
      /** An image pasted at this point of the prompt; `value` is its attachment id. */
      readonly type: "image";
      readonly value: string;
      readonly source: string;
      readonly start: number;
      readonly end: number;
    };

/**
 * An image placed inline in the prompt, as Delta does: the composer keeps it
 * in the text as this token (drawn as a thumbnail chip), and the send hands
 * the agent text and images in the order they were written. Only oren writes
 * it, so unlike `@` and `$` it needs no whitespace around it.
 */
const IMAGE_TOKEN_REGEX = /\u27E6image:([A-Za-z0-9_-]+)\u27E7/g;

export function inlineImageToken(attachmentId: string): string {
  return `\u27E6image:${attachmentId}\u27E7`;
}

/** The attachment ids of the images placed in `text`, in order. */
export function inlineImageIds(text: string): string[] {
  return Array.from(text.matchAll(IMAGE_TOKEN_REGEX), (match) => match[1] ?? "");
}

/** `text` with its inline images taken out, and where each one stood in what is left. */
export function splitInlineImages(text: string): { readonly text: string; readonly offsets: number[] } {
  const offsets: number[] = [];
  let out = "";
  let cursor = 0;
  for (const match of text.matchAll(IMAGE_TOKEN_REGEX)) {
    const start = match.index ?? 0;
    out += text.slice(cursor, start);
    offsets.push(out.length);
    cursor = start + match[0].length;
  }
  out += text.slice(cursor);
  return { text: out, offsets };
}

export function stripInlineImageTokens(text: string): string {
  return splitInlineImages(text).text;
}

export interface CollectComposerInlineTokensOptions {
  readonly preserveTrailingFrom?: ReadonlyArray<ComposerInlineToken>;
}

const SKILL_TOKEN_REGEX = /(^|\s)\$([a-zA-Z][a-zA-Z0-9:_-]*)(?=\s)/g;
const MENTION_TOKEN_REGEX = /(^|\s)@(?:"((?:\\.|[^"\\])*)"|([^\s@"]+))(?=\s)/g;
// A file link is whole at its closing bracket, so punctuation (or nothing) may follow it.
const FILE_LINK_TOKEN_REGEX =
  /(^|[\s("'])\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)(?=[\s.,;:!?)\]}"']|$)/g;
/** A folder or an extension: without one, `@media` or `@someone` is only a word. */
const PATH_LIKE_REGEX = /[\\/]|\.[A-Za-z0-9]/;
/** `$PATH`, `$HOME`: shell variables. No skill is named in capitals. */
const SHELL_VARIABLE_REGEX = /^[A-Z][A-Z0-9_]*$/;
const URI_SCHEME_REGEX = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const WINDOWS_DRIVE_PATH_REGEX = /^[A-Za-z]:[\\/]/;
// Autocomplete emits canonical file links, so ambiguous bare @scope/package text stays a package.
const SCOPED_PACKAGE_REFERENCE_REGEX =
  /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?:\/[^\s@"]+)*$/;

/** Whether an unquoted `@…` names a file rather than a person, a CSS rule or a package. */
function isBarePathMention(text: string): boolean {
  return PATH_LIKE_REGEX.test(text) && !SCOPED_PACKAGE_REFERENCE_REGEX.test(text);
}

function collectMentionTokens(text: string): ComposerInlineToken[] {
  const matches: ComposerInlineToken[] = [];

  for (const match of text.matchAll(FILE_LINK_TOKEN_REGEX)) {
    const fullMatch = match[0];
    const prefix = match[1] ?? "";
    const label = (match[2] ?? "").replace(/\\(.)/g, "$1");
    const encodedPath = match[3] ?? "";
    let path = encodedPath;
    try {
      path = decodeURIComponent(encodedPath);
    } catch {
      // Preserve malformed source rather than dropping a user-authored token.
    }
    const separatorIndex = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
    const basename = separatorIndex >= 0 ? path.slice(separatorIndex + 1) : path;
    const hasExternalScheme = URI_SCHEME_REGEX.test(path) && !WINDOWS_DRIVE_PATH_REGEX.test(path);
    if (!path || hasExternalScheme || label !== basename) {
      continue;
    }
    const start = (match.index ?? 0) + prefix.length;
    const end = start + fullMatch.length - prefix.length;
    matches.push({
      type: "mention",
      value: path,
      source: text.slice(start, end),
      start,
      end,
    });
  }

  for (const match of text.matchAll(MENTION_TOKEN_REGEX)) {
    const fullMatch = match[0];
    const prefix = match[1] ?? "";
    const quotedPath = match[2];
    const path = quotedPath !== undefined ? quotedPath.replace(/\\(.)/g, "$1") : (match[3] ?? "");
    if (!path || (quotedPath === undefined && !isBarePathMention(path))) {
      continue;
    }
    const start = (match.index ?? 0) + prefix.length;
    const end = start + fullMatch.length - prefix.length;
    matches.push({
      type: "mention",
      value: path,
      source: text.slice(start, end),
      start,
      end,
    });
  }

  return matches;
}

export function collectComposerInlineTokens(
  text: string,
  options: CollectComposerInlineTokensOptions = {},
): ReadonlyArray<ComposerInlineToken> {
  const matches = collectMentionTokens(text);

  for (const link of findContextLinks(text)) {
    const href = link.source.slice(link.source.lastIndexOf("](") + 2, -1);
    matches.push({ type: "context", value: href, label: link.label, source: link.source, start: link.start, end: link.end });
  }

  for (const match of text.matchAll(IMAGE_TOKEN_REGEX)) {
    const start = match.index ?? 0;
    matches.push({
      type: "image",
      value: match[1] ?? "",
      source: match[0],
      start,
      end: start + match[0].length,
    });
  }

  for (const match of text.matchAll(SKILL_TOKEN_REGEX)) {
    const fullMatch = match[0];
    const prefix = match[1] ?? "";
    const value = match[2] ?? "";
    if (!value || SHELL_VARIABLE_REGEX.test(value)) {
      continue;
    }
    const start = (match.index ?? 0) + prefix.length;
    const end = start + fullMatch.length - prefix.length;
    matches.push({
      type: "skill",
      value,
      source: text.slice(start, end),
      start,
      end,
    });
  }

  for (const token of options.preserveTrailingFrom ?? []) {
    if (
      token.end === text.length &&
      text.slice(token.start, token.end) === token.source &&
      !matches.some(
        (match) =>
          match.type === token.type && match.start === token.start && match.end === token.end,
      )
    ) {
      matches.push(token);
    }
  }

  return [...matches].sort((left, right) => left.start - right.start);
}
