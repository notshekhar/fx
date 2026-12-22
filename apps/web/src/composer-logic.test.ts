import { describe, expect, it } from "vitest";

import {
  clampCollapsedComposerCursor,
  collapseExpandedComposerCursor,
  detectComposerTrigger,
  expandCollapsedComposerCursor,
  isCollapsedCursorAdjacentToInlineToken,
  parseStandaloneComposerSlashCommand,
  replaceTextRange,
  resolveComposerEscapeAction,
  resolveGlobalRunningTurnShortcutAction,
  shouldSubmitComposerOnEnter,
} from "./composer-logic";

describe("shouldSubmitComposerOnEnter", () => {
  const press = (submitKey: "mod-enter" | "enter", shiftKey: boolean, submitModifier: boolean) =>
    shouldSubmitComposerOnEnter({ submitKey, shiftKey, submitModifier });

  it("writes a new line on plain Enter when ⌘ Enter sends", () => {
    expect(press("mod-enter", false, false)).toBe(false);
  });

  it("sends on ⌘ Enter under either choice", () => {
    expect(press("mod-enter", false, true)).toBe(true);
    expect(press("enter", false, true)).toBe(true);
  });

  it("sends on plain Enter when Enter sends", () => {
    expect(press("enter", false, false)).toBe(true);
  });

  it("writes a new line on Shift Enter under either choice", () => {
    expect(press("mod-enter", true, false)).toBe(false);
    expect(press("enter", true, false)).toBe(false);
  });
});

describe("detectComposerTrigger", () => {
  it("detects a # pull-request trigger by number or word, but not a ## heading", () => {
    const text = "Review #12";
    expect(detectComposerTrigger(text, text.length)).toEqual({
      kind: "pull-request",
      query: "12",
      rangeStart: "Review ".length,
      rangeEnd: text.length,
    });
    expect(detectComposerTrigger("#", 1)?.kind).toBe("pull-request");
    expect(detectComposerTrigger("##", 2)).toBeNull();
  });

  it("counts a thread, project, model or PR chip as one collapsed character", () => {
    const text = "see [Login bug](oren-context://thread/abc) now";
    expect(collapseExpandedComposerCursor(text, text.length)).toBe("see ".length + 1 + " now".length);
    expect(expandCollapsedComposerCursor(text, "see ".length + 1)).toBe(text.length - " now".length);
  });

  it("detects @path trigger at cursor", () => {
    const text = "Please check @src/com";
    const trigger = detectComposerTrigger(text, text.length);

    expect(trigger).toEqual({
      kind: "path",
      query: "src/com",
      rangeStart: "Please check ".length,
      rangeEnd: text.length,
    });
  });

  it("detects slash command token while typing command name", () => {
    const text = "/mo";
    const trigger = detectComposerTrigger(text, text.length);

    expect(trigger).toEqual({
      kind: "slash-command",
      query: "mo",
      rangeStart: 0,
      rangeEnd: text.length,
    });
  });

  it("keeps /model as a slash command item", () => {
    const text = "/model";
    const trigger = detectComposerTrigger(text, text.length);

    expect(trigger).toEqual({
      kind: "slash-command",
      query: "model",
      rangeStart: 0,
      rangeEnd: text.length,
    });
  });

  it("does not keep a subcommand trigger active after /model arguments", () => {
    const text = "/model spark";
    const trigger = detectComposerTrigger(text, text.length);

    expect(trigger).toBeNull();
  });

  it("detects non-model slash commands while typing", () => {
    const text = "/pl";
    const trigger = detectComposerTrigger(text, text.length);

    expect(trigger).toEqual({
      kind: "slash-command",
      query: "pl",
      rangeStart: 0,
      rangeEnd: text.length,
    });
  });

  it("keeps slash command detection active for provider commands", () => {
    const text = "/rev";
    const trigger = detectComposerTrigger(text, text.length);

    expect(trigger).toEqual({
      kind: "slash-command",
      query: "rev",
      rangeStart: 0,
      rangeEnd: text.length,
    });
  });

  it("detects $skill trigger at cursor", () => {
    const text = "Use $gh-fi";
    const trigger = detectComposerTrigger(text, text.length);

    expect(trigger).toEqual({
      kind: "skill",
      query: "gh-fi",
      rangeStart: "Use ".length,
      rangeEnd: text.length,
    });
  });

  it("detects @path trigger in the middle of existing text", () => {
    // User typed @ between "inspect " and "in this sentence"
    const text = "Please inspect @in this sentence";
    const cursorAfterAt = "Please inspect @".length;

    const trigger = detectComposerTrigger(text, cursorAfterAt);
    expect(trigger).toEqual({
      kind: "path",
      query: "",
      rangeStart: "Please inspect ".length,
      rangeEnd: cursorAfterAt,
    });
  });

  it("detects @path trigger with query typed mid-text", () => {
    // User typed @sr between "inspect " and "in this sentence"
    const text = "Please inspect @srin this sentence";
    const cursorAfterQuery = "Please inspect @sr".length;

    const trigger = detectComposerTrigger(text, cursorAfterQuery);
    expect(trigger).toEqual({
      kind: "path",
      query: "sr",
      rangeStart: "Please inspect ".length,
      rangeEnd: cursorAfterQuery,
    });
  });

  it("detects trigger with true cursor even when regex-based mention detection would false-match", () => {
    // MENTION_TOKEN_REGEX can false-match plain text like "@in" as a mention.
    // The fix bypasses it by computing the expanded cursor from the Lexical node tree.
    const text = "Please inspect @in this sentence";
    const cursorAfterAt = "Please inspect @".length;

    const trigger = detectComposerTrigger(text, cursorAfterAt);
    expect(trigger).not.toBeNull();
    expect(trigger?.kind).toBe("path");
    expect(trigger?.query).toBe("");
  });
});

describe("replaceTextRange", () => {
  it("replaces a text range and returns new cursor", () => {
    const replaced = replaceTextRange("hello @src", 6, 10, "");
    expect(replaced).toEqual({
      text: "hello ",
      cursor: 6,
    });
  });
});

describe("expandCollapsedComposerCursor", () => {
  it("keeps cursor unchanged when no mention segment is present", () => {
    expect(expandCollapsedComposerCursor("plain text", 5)).toBe(5);
  });

  it("maps collapsed mention cursor to expanded text cursor", () => {
    const text = "what's in my @AGENTS.md fsfdas";
    const collapsedCursorAfterMention = "what's in my ".length + 2;
    const expandedCursorAfterMention = "what's in my @AGENTS.md ".length;

    expect(expandCollapsedComposerCursor(text, collapsedCursorAfterMention)).toBe(
      expandedCursorAfterMention,
    );
  });

  it("maps collapsed quoted mention cursor to expanded text cursor", () => {
    const text = 'what is in @"My File.md" please';
    const collapsedCursorAfterMention = "what is in ".length + 2;
    const expandedCursorAfterMention = 'what is in @"My File.md" '.length;

    expect(expandCollapsedComposerCursor(text, collapsedCursorAfterMention)).toBe(
      expandedCursorAfterMention,
    );
  });

  it("maps collapsed markdown file links to their expanded source offsets", () => {
    const text = "what's in [AGENTS.md](AGENTS.md) please";
    const collapsedCursorAfterMention = "what's in ".length + 2;
    const expandedCursorAfterMention = "what's in [AGENTS.md](AGENTS.md) ".length;

    expect(expandCollapsedComposerCursor(text, collapsedCursorAfterMention)).toBe(
      expandedCursorAfterMention,
    );
  });

  it("allows path trigger detection to close after selecting a mention", () => {
    const text = "what's in my @AGENTS.md ";
    const collapsedCursorAfterMention = "what's in my ".length + 2;
    const expandedCursor = expandCollapsedComposerCursor(text, collapsedCursorAfterMention);

    expect(detectComposerTrigger(text, expandedCursor)).toBeNull();
  });

  it("maps collapsed skill cursor to expanded text cursor", () => {
    const text = "run $review-follow-up then";
    const collapsedCursorAfterSkill = "run ".length + 2;
    const expandedCursorAfterSkill = "run $review-follow-up ".length;

    expect(expandCollapsedComposerCursor(text, collapsedCursorAfterSkill)).toBe(
      expandedCursorAfterSkill,
    );
  });
});

describe("collapseExpandedComposerCursor", () => {
  it("keeps cursor unchanged when no mention segment is present", () => {
    expect(collapseExpandedComposerCursor("plain text", 5)).toBe(5);
  });

  it("maps expanded mention cursor back to collapsed cursor", () => {
    const text = "what's in my @AGENTS.md fsfdas";
    const collapsedCursorAfterMention = "what's in my ".length + 2;
    const expandedCursorAfterMention = "what's in my @AGENTS.md ".length;

    expect(collapseExpandedComposerCursor(text, expandedCursorAfterMention)).toBe(
      collapsedCursorAfterMention,
    );
  });

  it("maps expanded quoted mention cursor back to collapsed cursor", () => {
    const text = 'what is in @"My File.md" please';
    const collapsedCursorAfterMention = "what is in ".length + 2;
    const expandedCursorAfterMention = 'what is in @"My File.md" '.length;

    expect(collapseExpandedComposerCursor(text, expandedCursorAfterMention)).toBe(
      collapsedCursorAfterMention,
    );
  });

  it("maps expanded markdown file link cursors back to collapsed offsets", () => {
    const text = "what's in [AGENTS.md](AGENTS.md) please";
    const collapsedCursorAfterMention = "what's in ".length + 2;
    const expandedCursorAfterMention = "what's in [AGENTS.md](AGENTS.md) ".length;

    expect(collapseExpandedComposerCursor(text, expandedCursorAfterMention)).toBe(
      collapsedCursorAfterMention,
    );
  });

  it("keeps package-like text expanded when another mention already exists earlier", () => {
    const text = "open @AGENTS.md then @src/index.ts ";
    const expandedCursor = text.length;
    const collapsedCursor = collapseExpandedComposerCursor(text, expandedCursor);

    expect(collapsedCursor).toBe("open ".length + 1 + " then @src/index.ts ".length);
    expect(expandCollapsedComposerCursor(text, collapsedCursor)).toBe(expandedCursor);
  });

  it("collapses only genuine mentions when package-like text exists earlier", () => {
    const text = "install @scope/pkg then @README.md ";
    const expandedCursor = text.length;
    const collapsedCursor = collapseExpandedComposerCursor(text, expandedCursor);

    expect(collapsedCursor).toBe("install @scope/pkg then ".length + 1 + " ".length);
    expect(expandCollapsedComposerCursor(text, collapsedCursor)).toBe(expandedCursor);
  });

  it("maps expanded skill cursor back to collapsed cursor", () => {
    const text = "run $review-follow-up then";
    const collapsedCursorAfterSkill = "run ".length + 2;
    const expandedCursorAfterSkill = "run $review-follow-up ".length;

    expect(collapseExpandedComposerCursor(text, expandedCursorAfterSkill)).toBe(
      collapsedCursorAfterSkill,
    );
  });
});

describe("clampCollapsedComposerCursor", () => {
  it("clamps to collapsed prompt length when mentions are present", () => {
    const text = "open @AGENTS.md then ";

    expect(clampCollapsedComposerCursor(text, text.length)).toBe(
      "open ".length + 1 + " then ".length,
    );
    expect(clampCollapsedComposerCursor(text, Number.POSITIVE_INFINITY)).toBe(
      "open ".length + 1 + " then ".length,
    );
  });
});

describe("replaceTextRange trailing space consumption", () => {
  it("double space after insertion when replacement ends with space", () => {
    // Simulates: "and then |@AG| summarize" where | marks replacement range
    // The replacement is "@AGENTS.md " (with trailing space)
    // But if we don't extend rangeEnd, the existing space stays
    const text = "and then @AG summarize";
    const rangeStart = "and then ".length;
    const rangeEnd = "and then @AG".length;

    // Without consuming trailing space: double space
    const withoutConsume = replaceTextRange(text, rangeStart, rangeEnd, "@AGENTS.md ");
    expect(withoutConsume.text).toBe("and then @AGENTS.md  summarize");

    // With consuming trailing space: single space
    const extendedEnd = text[rangeEnd] === " " ? rangeEnd + 1 : rangeEnd;
    const withConsume = replaceTextRange(text, rangeStart, extendedEnd, "@AGENTS.md ");
    expect(withConsume.text).toBe("and then @AGENTS.md summarize");
  });
});

describe("isCollapsedCursorAdjacentToInlineToken", () => {
  it("returns false when no mention exists", () => {
    expect(isCollapsedCursorAdjacentToInlineToken("plain text", 6, "left")).toBe(false);
    expect(isCollapsedCursorAdjacentToInlineToken("plain text", 6, "right")).toBe(false);
  });

  it("keeps @query typing non-adjacent while no mention pill exists", () => {
    const text = "hello @pac";
    expect(isCollapsedCursorAdjacentToInlineToken(text, text.length, "left")).toBe(false);
    expect(isCollapsedCursorAdjacentToInlineToken(text, text.length, "right")).toBe(false);
  });

  it("detects left adjacency only when cursor is directly after a mention", () => {
    const text = "open @AGENTS.md next";
    const mentionStart = "open ".length;
    const mentionEnd = mentionStart + 1;

    expect(isCollapsedCursorAdjacentToInlineToken(text, mentionEnd, "left")).toBe(true);
    expect(isCollapsedCursorAdjacentToInlineToken(text, mentionStart, "left")).toBe(false);
    expect(isCollapsedCursorAdjacentToInlineToken(text, mentionEnd + 1, "left")).toBe(false);
  });

  it("detects right adjacency only when cursor is directly before a mention", () => {
    const text = "open @AGENTS.md next";
    const mentionStart = "open ".length;
    const mentionEnd = mentionStart + 1;

    expect(isCollapsedCursorAdjacentToInlineToken(text, mentionStart, "right")).toBe(true);
    expect(isCollapsedCursorAdjacentToInlineToken(text, mentionEnd, "right")).toBe(false);
    expect(isCollapsedCursorAdjacentToInlineToken(text, mentionStart - 1, "right")).toBe(false);
  });
  it("treats skill pills as inline tokens for adjacency checks", () => {
    const text = "run $review-follow-up next";
    const tokenStart = "run ".length;
    const tokenEnd = tokenStart + 1;

    expect(isCollapsedCursorAdjacentToInlineToken(text, tokenEnd, "left")).toBe(true);
    expect(isCollapsedCursorAdjacentToInlineToken(text, tokenStart, "right")).toBe(true);
  });
});

describe("parseStandaloneComposerSlashCommand", () => {
  it("parses /clear and /new as the same fresh-session command", () => {
    // Both mean "start a new session" in an agent's terminal UI; here that is
    // a new thread. Unhandled, they were sent to the agent as literal text.
    expect(parseStandaloneComposerSlashCommand("/clear")).toBe("clear");
    expect(parseStandaloneComposerSlashCommand("  /new  ")).toBe("clear");
    expect(parseStandaloneComposerSlashCommand("/CLEAR")).toBe("clear");
  });

  it("sends every other slash command to the agent as written", () => {
    expect(parseStandaloneComposerSlashCommand("/plan")).toBeNull();
    expect(parseStandaloneComposerSlashCommand("/agents")).toBeNull();
    expect(parseStandaloneComposerSlashCommand("/mcp")).toBeNull();
    // "/clear the cache please" is a message, not the command.
    expect(parseStandaloneComposerSlashCommand("/clear the cache please")).toBeNull();
  });
});

describe("resolveComposerEscapeAction", () => {
  const base = { isRunning: true, hasBlockingOverlay: false, hasSendableContent: false };

  it("parks what you typed instead of killing the turn", () => {
    // A message just typed is something you want the agent to get to next.
    // Aborting on it would throw away both the turn AND the intent.
    expect(resolveComposerEscapeAction({ ...base, hasSendableContent: true })).toBe("queue");
  });

  it("aborts when there is nothing to park", () => {
    expect(resolveComposerEscapeAction(base)).toBe("interrupt");
  });

  it("does nothing when the agent is idle", () => {
    // Escape belongs to the editor then — clearing a selection, blurring — and
    // there is no turn to stop.
    expect(resolveComposerEscapeAction({ ...base, isRunning: false })).toBe("ignore");
    expect(
      resolveComposerEscapeAction({ ...base, isRunning: false, hasSendableContent: true }),
    ).toBe("ignore");
  });

  it("yields to anything in front of the composer", () => {
    // A model picker, an approval prompt or the question panel each close on
    // Escape. Stealing it would strand the user inside the overlay.
    expect(resolveComposerEscapeAction({ ...base, hasBlockingOverlay: true })).toBe("ignore");
    expect(
      resolveComposerEscapeAction({ ...base, hasBlockingOverlay: true, hasSendableContent: true }),
    ).toBe("ignore");
  });
});

describe("resolveGlobalRunningTurnShortcutAction", () => {
  const base = {
    key: "Escape",
    defaultPrevented: false,
    isComposing: false,
    submitModifier: false,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    isRunning: true,
    hasQueuedMessages: false,
    canSendQueued: true,
    hasBlockingOverlay: false,
    isEditableTarget: false,
    isTerminalFocused: false,
    isFileEditorFocused: false,
    isCommandPaletteOpen: false,
  };

  it("interrupts on plain Escape while running and unfocused", () => {
    expect(resolveGlobalRunningTurnShortcutAction(base)).toBe("interrupt");
    expect(resolveGlobalRunningTurnShortcutAction({ ...base, shiftKey: true })).toBe("ignore");
    expect(resolveGlobalRunningTurnShortcutAction({ ...base, metaKey: true })).toBe("ignore");
    expect(resolveGlobalRunningTurnShortcutAction({ ...base, ctrlKey: true })).toBe("ignore");
    expect(resolveGlobalRunningTurnShortcutAction({ ...base, altKey: true })).toBe("ignore");
  });

  it("force-sends queued messages on submit modifier + Enter while running and unfocused", () => {
    expect(
      resolveGlobalRunningTurnShortcutAction({
        ...base,
        key: "Enter",
        submitModifier: true,
        metaKey: true,
        hasQueuedMessages: true,
      }),
    ).toBe("send-queued");
    // No queued messages, or plain Enter, or Shift/Alt held, or cannot send.
    expect(
      resolveGlobalRunningTurnShortcutAction({
        ...base,
        key: "Enter",
        submitModifier: true,
        metaKey: true,
        hasQueuedMessages: false,
      }),
    ).toBe("ignore");
    expect(
      resolveGlobalRunningTurnShortcutAction({
        ...base,
        key: "Enter",
        submitModifier: false,
        hasQueuedMessages: true,
      }),
    ).toBe("ignore");
    expect(
      resolveGlobalRunningTurnShortcutAction({
        ...base,
        key: "Enter",
        submitModifier: true,
        metaKey: true,
        shiftKey: true,
        hasQueuedMessages: true,
      }),
    ).toBe("ignore");
    expect(
      resolveGlobalRunningTurnShortcutAction({
        ...base,
        key: "Enter",
        submitModifier: true,
        metaKey: true,
        altKey: true,
        hasQueuedMessages: true,
      }),
    ).toBe("ignore");
    expect(
      resolveGlobalRunningTurnShortcutAction({
        ...base,
        key: "Enter",
        submitModifier: true,
        metaKey: true,
        hasQueuedMessages: true,
        canSendQueued: false,
      }),
    ).toBe("ignore");
  });

  it("ignores events when idle, already handled, composing, or inside another focus context", () => {
    const enterQueue = {
      ...base,
      key: "Enter",
      submitModifier: true,
      metaKey: true,
      hasQueuedMessages: true,
    };
    const guards = [
      { isRunning: false },
      { defaultPrevented: true },
      { isComposing: true },
      { hasBlockingOverlay: true },
      { isEditableTarget: true },
      { isTerminalFocused: true },
      { isFileEditorFocused: true },
      { isCommandPaletteOpen: true },
    ];
    for (const guard of guards) {
      expect(resolveGlobalRunningTurnShortcutAction({ ...base, ...guard })).toBe("ignore");
      expect(resolveGlobalRunningTurnShortcutAction({ ...enterQueue, ...guard })).toBe("ignore");
    }
  });
});

describe("inline image cursor", () => {
  it("counts an inline image as one collapsed character", () => {
    const text = `ab⟦image:img-1⟧cd`;
    const tokenLength = "⟦image:img-1⟧".length;
    expect(collapseExpandedComposerCursor(text, 2 + tokenLength)).toBe(3);
    expect(expandCollapsedComposerCursor(text, 3)).toBe(2 + tokenLength);
    expect(isCollapsedCursorAdjacentToInlineToken(text, 3, "left")).toBe(true);
  });
});
