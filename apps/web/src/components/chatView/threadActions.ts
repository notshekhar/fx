import type { useChatViewCommands, useComposerDraftActions } from "../../hooks/useChatViewCommands";

/** The server commands the chat page issues, as the hooks here receive them. */
export type ChatViewCommands = ReturnType<typeof useChatViewCommands>;

/** The writes the chat page makes to the composer's draft. */
export type ComposerDraftActions = ReturnType<typeof useComposerDraftActions>;
