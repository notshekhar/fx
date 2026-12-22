import type { SubmitKey } from "@loop/contracts/settings";
import { splitPromptIntoComposerSegments } from "./composer-editor-mentions";

/** `path`: `@` files, threads, projects and models; `pull-request`: `#`. */
export type ComposerTriggerKind = "path" | "slash-command" | "skill" | "pull-request";
/**
 * The composer's own slash commands: pick a model, start a fresh thread, or
 * set a goal (`/goal`, which oren core answers itself).
 * Anything else typed after `/` goes to the agent as written.
 */
export type ComposerSlashCommand = "model" | "clear" | "goal" | "attach";

export interface ComposerTrigger {
  kind: ComposerTriggerKind;
  query: string;
  rangeStart: number;
  rangeEnd: number;
}

/**
 * Whether Enter sends. Shift+Enter is always a new line and ⌘↵ (Ctrl+Enter off
 * macOS) always sends; plain Enter sends only when the user chose it in
 * Settings → General → Send with.
 */
export function shouldSubmitComposerOnEnter(input: {
  submitKey: SubmitKey;
  shiftKey: boolean;
  /** Cmd on macOS, Ctrl elsewhere, was held. */
  submitModifier: boolean;
}): boolean {
  if (input.shiftKey) return false;
  return input.submitModifier || input.submitKey === "enter";
}

/** The send key as the composer's hints write it. */
export function submitKeyLabel(submitKey: SubmitKey): string {
  return submitKey === "enter" ? "↵" : "⌘↵";
}

/** Whether the key event holds the platform's send modifier: Cmd on macOS, Ctrl elsewhere. */
export function hasSubmitModifier(event: { metaKey: boolean; ctrlKey: boolean }): boolean {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  return mac ? event.metaKey : event.ctrlKey;
}

/**
 * What Escape means in the composer while the agent is working.
 *
 * The terminal's Escape aborts the turn outright. Here it reads what is in the
 * box first: a message you have just typed is something you want the agent to
 * get to next, not a reason to kill what it is doing — so Escape parks it, and
 * only aborts when there is nothing to park. One key covers both halves of
 * "stop what you're doing".
 *
 * `"ignore"` means Escape belongs to something else on screen — a picker, an
 * approval prompt, the question panel — and must be left alone to close it.
 */
export type ComposerEscapeAction = "queue" | "interrupt" | "ignore";

export function resolveComposerEscapeAction(input: {
  /** The session is mid-turn. Escape has no new meaning when it is not. */
  isRunning: boolean;
  /** Something in front of the composer already owns Escape. */
  hasBlockingOverlay: boolean;
  /** There is a message worth parking. */
  hasSendableContent: boolean;
}): ComposerEscapeAction {
  if (!input.isRunning || input.hasBlockingOverlay) return "ignore";
  return input.hasSendableContent ? "queue" : "interrupt";
}

export type GlobalRunningTurnShortcutAction = "interrupt" | "send-queued" | "ignore";

/**
 * Decides whether a window-level bubble-phase keydown event should stop a
 * running turn (plain Esc) or force-send queued messages (⌘↵ / Ctrl+Enter)
 * when focus is outside the chat input.
 */
export function resolveGlobalRunningTurnShortcutAction(input: {
  key: string;
  defaultPrevented: boolean;
  isComposing: boolean;
  /** Cmd on macOS, Ctrl elsewhere, was held. */
  submitModifier: boolean;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  isRunning: boolean;
  hasQueuedMessages: boolean;
  canSendQueued: boolean;
  hasBlockingOverlay: boolean;
  isEditableTarget: boolean;
  isTerminalFocused: boolean;
  isFileEditorFocused: boolean;
  isCommandPaletteOpen: boolean;
}): GlobalRunningTurnShortcutAction {
  if (input.defaultPrevented || input.isComposing || !input.isRunning) return "ignore";
  if (
    input.hasBlockingOverlay ||
    input.isEditableTarget ||
    input.isTerminalFocused ||
    input.isFileEditorFocused ||
    input.isCommandPaletteOpen
  ) {
    return "ignore";
  }
  if (
    input.key === "Escape" &&
    !input.metaKey &&
    !input.ctrlKey &&
    !input.altKey &&
    !input.shiftKey
  ) {
    return "interrupt";
  }
  if (
    input.key === "Enter" &&
    input.submitModifier &&
    !input.shiftKey &&
    !input.altKey &&
    input.hasQueuedMessages &&
    input.canSendQueued
  ) {
    return "send-queued";
  }
  return "ignore";
}

type CollapsibleSegment =
  | { type: "text"; text: string }
  | { type: "mention" }
  | { type: "skill" }
  | { type: "image" }
  | { type: "context" };

const isInlineTokenSegment = (segment: CollapsibleSegment): boolean => segment.type !== "text";

function clampCursor(text: string, cursor: number): number {
  if (!Number.isFinite(cursor)) return text.length;
  return Math.max(0, Math.min(text.length, Math.floor(cursor)));
}

function isWhitespace(char: string): boolean {
  return char === " " || char === "\n" || char === "\t" || char === "\r";
}

function tokenStartForCursor(text: string, cursor: number): number {
  let index = cursor - 1;
  while (index >= 0 && !isWhitespace(text[index] ?? "")) {
    index -= 1;
  }
  return index + 1;
}

export function expandCollapsedComposerCursor(text: string, cursorInput: number): number {
  const collapsedCursor = clampCursor(text, cursorInput);
  const segments = splitPromptIntoComposerSegments(text);
  if (segments.length === 0) {
    return collapsedCursor;
  }

  let remaining = collapsedCursor;
  let expandedCursor = 0;

  for (const segment of segments) {
    if (segment.type === "mention" || segment.type === "image" || segment.type === "context") {
      const expandedLength = segment.source.length;
      if (remaining <= 1) {
        return expandedCursor + (remaining === 0 ? 0 : expandedLength);
      }
      remaining -= 1;
      expandedCursor += expandedLength;
      continue;
    }
    if (segment.type === "skill") {
      const expandedLength = segment.name.length + 1;
      if (remaining <= 1) {
        return expandedCursor + (remaining === 0 ? 0 : expandedLength);
      }
      remaining -= 1;
      expandedCursor += expandedLength;
      continue;
    }

    const segmentLength = segment.text.length;
    if (remaining <= segmentLength) {
      return expandedCursor + remaining;
    }
    remaining -= segmentLength;
    expandedCursor += segmentLength;
  }

  return expandedCursor;
}

function collapsedSegmentLength(segment: CollapsibleSegment): number {
  if (segment.type === "text") {
    return segment.text.length;
  }
  return 1;
}

function clampCollapsedComposerCursorForSegments(
  segments: ReadonlyArray<CollapsibleSegment>,
  cursorInput: number,
): number {
  const collapsedLength = segments.reduce(
    (total, segment) => total + collapsedSegmentLength(segment),
    0,
  );
  if (!Number.isFinite(cursorInput)) {
    return collapsedLength;
  }
  return Math.max(0, Math.min(collapsedLength, Math.floor(cursorInput)));
}

export function clampCollapsedComposerCursor(text: string, cursorInput: number): number {
  return clampCollapsedComposerCursorForSegments(
    splitPromptIntoComposerSegments(text),
    cursorInput,
  );
}

export function collapseExpandedComposerCursor(text: string, cursorInput: number): number {
  const expandedCursor = clampCursor(text, cursorInput);
  const segments = splitPromptIntoComposerSegments(text);
  if (segments.length === 0) {
    return expandedCursor;
  }

  let remaining = expandedCursor;
  let collapsedCursor = 0;

  for (const segment of segments) {
    if (segment.type === "mention" || segment.type === "image" || segment.type === "context") {
      const expandedLength = segment.source.length;
      if (remaining === 0) {
        return collapsedCursor;
      }
      if (remaining <= expandedLength) {
        return collapsedCursor + 1;
      }
      remaining -= expandedLength;
      collapsedCursor += 1;
      continue;
    }
    if (segment.type === "skill") {
      const expandedLength = segment.name.length + 1;
      if (remaining === 0) {
        return collapsedCursor;
      }
      if (remaining <= expandedLength) {
        return collapsedCursor + 1;
      }
      remaining -= expandedLength;
      collapsedCursor += 1;
      continue;
    }

    const segmentLength = segment.text.length;
    if (remaining <= segmentLength) {
      return collapsedCursor + remaining;
    }
    remaining -= segmentLength;
    collapsedCursor += segmentLength;
  }

  return collapsedCursor;
}

export function isCollapsedCursorAdjacentToInlineToken(
  text: string,
  cursorInput: number,
  direction: "left" | "right",
): boolean {
  const segments = splitPromptIntoComposerSegments(text);
  if (!segments.some(isInlineTokenSegment)) {
    return false;
  }

  const cursor = clampCollapsedComposerCursorForSegments(segments, cursorInput);
  let collapsedOffset = 0;

  for (const segment of segments) {
    if (isInlineTokenSegment(segment)) {
      if (direction === "left" && cursor === collapsedOffset + 1) {
        return true;
      }
      if (direction === "right" && cursor === collapsedOffset) {
        return true;
      }
    }
    collapsedOffset += collapsedSegmentLength(segment);
  }

  return false;
}

export function detectComposerTrigger(text: string, cursorInput: number): ComposerTrigger | null {
  const cursor = clampCursor(text, cursorInput);
  const lineStart = text.lastIndexOf("\n", Math.max(0, cursor - 1)) + 1;
  const linePrefix = text.slice(lineStart, cursor);

  if (linePrefix.startsWith("/")) {
    const commandMatch = /^\/(\S*)$/.exec(linePrefix);
    if (commandMatch) {
      const commandQuery = commandMatch[1] ?? "";
      return {
        kind: "slash-command",
        query: commandQuery,
        rangeStart: lineStart,
        rangeEnd: cursor,
      };
    }
  }

  const tokenStart = tokenStartForCursor(text, cursor);
  const token = text.slice(tokenStart, cursor);
  // `#` and a number or word browses pull requests; `##` is a heading, not a PR.
  if (/^#[\w-]*$/.test(token)) {
    return {
      kind: "pull-request",
      query: token.slice(1),
      rangeStart: tokenStart,
      rangeEnd: cursor,
    };
  }
  if (token.startsWith("$")) {
    return {
      kind: "skill",
      query: token.slice(1),
      rangeStart: tokenStart,
      rangeEnd: cursor,
    };
  }
  if (!token.startsWith("@")) {
    return null;
  }

  return {
    kind: "path",
    query: token.slice(1),
    rangeStart: tokenStart,
    rangeEnd: cursor,
  };
}

/** A slash command typed alone and submitted, which acts instead of sending. */
export function parseStandaloneComposerSlashCommand(
  text: string,
): Exclude<ComposerSlashCommand, "model"> | null {
  // `/clear` and `/new` both start a fresh session in an agent's terminal UI;
  // the app's equivalent is a new thread.
  return /^\/(clear|new)\s*$/i.test(text.trim()) ? "clear" : null;
}

export function replaceTextRange(
  text: string,
  rangeStart: number,
  rangeEnd: number,
  replacement: string,
): { text: string; cursor: number } {
  const safeStart = Math.max(0, Math.min(text.length, rangeStart));
  const safeEnd = Math.max(safeStart, Math.min(text.length, rangeEnd));
  const nextText = `${text.slice(0, safeStart)}${replacement}${text.slice(safeEnd)}`;
  return { text: nextText, cursor: safeStart + replacement.length };
}
