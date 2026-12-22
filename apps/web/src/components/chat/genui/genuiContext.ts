/**
 * Where a ```spec block in a message lives: which message it belongs to (so
 * its live state is kept per message) and where its submit goes (the
 * thread's next user turn). Both are optional — markdown drawn outside a
 * thread still draws the UI, it just has nowhere to send a submission.
 */
import { createContext, type MouseEvent } from "react";

/** Sends a submitted UI's message as the person's next turn. */
export const GenUiSubmitContext = createContext<((text: string) => void) | undefined>(undefined);

/** The id of the message the markdown being drawn belongs to. */
export const GenUiScopeContext = createContext<string | undefined>(undefined);

/**
 * Follows a web link clicked inside a UI the way the chat's own links go: into
 * oren's browser panel. Left unset, or when it leaves the click alone, the
 * anchor's default (a new window) applies.
 */
export const GenUiLinkContext = createContext<
  ((event: MouseEvent<HTMLAnchorElement>, href: string) => void) | undefined
>(undefined);
