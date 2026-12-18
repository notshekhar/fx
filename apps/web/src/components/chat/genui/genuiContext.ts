/**
 * Where a ```spec block in a message lives: which message it belongs to (so
 * its live state is kept per message) and where its submit goes (the
 * thread's next user turn). Both are optional — markdown drawn outside a
 * thread still draws the UI, it just has nowhere to send a submission.
 */
import { createContext } from "react";

/** Sends a submitted UI's message as the person's next turn. */
export const GenUiSubmitContext = createContext<((text: string) => void) | undefined>(undefined);

/** The id of the message the markdown being drawn belongs to. */
export const GenUiScopeContext = createContext<string | undefined>(undefined);
