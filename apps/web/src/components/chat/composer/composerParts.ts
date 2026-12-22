import type { ClipboardEvent } from "react";
import type { makeCommandKeyHandler } from "./commandKeyHandler";
import type { ChatComposerProps } from "./types";
import type { ComposerCommandMenuState } from "./useComposerCommandMenu";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerFooterLayout } from "./useComposerFooterLayout";
import type { ComposerInputState } from "./useComposerInputState";
import type { ComposerMenuSelection } from "./useComposerMenuSelection";
import type { ComposerMentionDrop } from "./useComposerMentionDrop";
import type { ComposerModel } from "./useComposerModel";
import type { ComposerPromptEditing } from "./useComposerPromptEditing";
import type { ComposerStatus } from "./useComposerStatus";
import type { MobileComposer } from "./useMobileComposer";
import type { PromptStash } from "./usePromptStash";

/** Everything ChatComposer's hooks work out, for the components that draw it. */
export interface ComposerParts {
  props: ChatComposerProps;
  draft: ComposerDraft;
  model: ComposerModel;
  status: ComposerStatus;
  input: ComposerInputState;
  editing: ComposerPromptEditing;
  menu: ComposerCommandMenuState;
  selection: ComposerMenuSelection;
  stash: PromptStash;
  mobile: MobileComposer;
  mentionDrop: ComposerMentionDrop;
  footerLayout: ComposerFooterLayout;
  /** On a phone the answer's buttons sit in the input row, in place of the footer. */
  showMobilePendingAnswerActions: boolean;
  isComposerModelPickerOpen: boolean;
  setIsComposerModelPickerOpen: (open: boolean) => void;
  submitComposer: (event?: { preventDefault: () => void }) => void;
  onComposerCommandKey: ReturnType<typeof makeCommandKeyHandler>;
  onComposerPaste: (event: ClipboardEvent<HTMLElement>) => void;
  openComposerImage: (imageId: string) => void;
  scheduleComposerCollapseCheck: () => void;
  onInterruptPrimaryAction: () => void;
  onImplementPlanInNewThreadPrimaryAction: () => void;
}

/** What each component that draws a part of the composer takes. */
export interface ComposerPartsProps {
  composer: ComposerParts;
}
