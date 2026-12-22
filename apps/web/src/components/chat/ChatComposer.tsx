import type { ThreadId } from "@loop/contracts";
import { memo, useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useClientSettings } from "~/hooks/useSettings";
import { makeCommandKeyHandler } from "./composer/commandKeyHandler";
import { ComposerFooter } from "./composer/ComposerFooter";
import { ComposerInputRow } from "./composer/ComposerInputRow";
import type { ComposerParts } from "./composer/composerParts";
import type { ChatComposerProps } from "./composer/types";
import { useComposerCommandMenu, useMenuHighlightSync } from "./composer/useComposerCommandMenu";
import { useComposerDraft } from "./composer/useComposerDraft";
import { useComposerFileInsert } from "./composer/useComposerFileInsert";
import { useComposerFooterLayout } from "./composer/useComposerFooterLayout";
import { useComposerHandle } from "./composer/useComposerHandle";
import { useComposerImages } from "./composer/useComposerImages";
import {
  usePendingAnswerSync,
  useResetOnThreadChange,
  useSyncDraftRefs,
} from "./composer/useComposerInputSync";
import { useComposerInputState } from "./composer/useComposerInputState";
import { useComposerDragState, useComposerMentionDrop } from "./composer/useComposerMentionDrop";
import { useComposerMenuSelection } from "./composer/useComposerMenuSelection";
import { useComposerModel } from "./composer/useComposerModel";
import { useComposerPromptEditing } from "./composer/useComposerPromptEditing";
import { useComposerStatus } from "./composer/useComposerStatus";
import { useComposerSubmit } from "./composer/useComposerSubmit";
import { useMobileComposer, useMobileComposerCollapse } from "./composer/useMobileComposer";
import { usePersistComposerImages } from "./composer/usePersistComposerImages";
import { usePromptStash } from "./composer/usePromptStash";
import { useRunningTurnShortcuts } from "./composer/useRunningTurnShortcuts";

export type { ChatComposerHandle, ChatComposerProps } from "./composer/types";

/**
 * The composer. Each job lives in a hook or component of its own under
 * `composer/`; this file only connects them, so new behaviour goes there.
 */
export const ChatComposer = memo(function ChatComposer(props: ChatComposerProps) {
  const composer = useComposerParts(props);
  const inputRow = <ComposerInputRow composer={composer} />;
  const isFooterHidden =
    composer.mobile.isComposerCollapsedMobile || props.activePendingApproval || props.readOnlyRow;
  return (
    <form
      ref={composer.footerLayout.composerFormRef}
      onSubmit={composer.submitComposer}
      className="w-full min-w-0"
      data-chat-composer-form="true"
    >
      {props.inputDock ? createPortal(inputRow, props.inputDock) : inputRow}
      {isFooterHidden ? null : <ComposerFooter composer={composer} />}
    </form>
  );
});

/**
 * Every hook of the composer, in one fixed order. React runs effects in the
 * order the hooks are called, and some rely on it: `promptRef` follows the
 * draft before the effects that read it run.
 */
function useComposerParts(props: ChatComposerProps): ComposerParts {
  const { onImplementPlanInNewThread, onInterrupt } = props;
  const submitKey = useClientSettings((settings) => settings.submitKey);
  const [isComposerModelPickerOpen, setIsComposerModelPickerOpen] = useState(false);
  const openModelPicker = useCallback(() => setIsComposerModelPickerOpen(true), []);
  /**
   * Count of pasted images still being compressed, per thread. Reserved
   * against the attachment limit so concurrent pastes can't overshoot it,
   * and checked by `submitComposer` so a send can't race an image into the
   * next draft.
   */
  const pendingImageCompressionsRef = useRef<Map<ThreadId, number>>(new Map());
  // `/attach` runs from the memoized menu handler; the ref keeps it on
  // this render's insert (the model's attachment support, the thread).
  const attachFromPickerRef = useRef<() => void>(() => undefined);

  const draft = useComposerDraft(props.composerDraftTarget);
  const model = useComposerModel(props, draft);
  const status = useComposerStatus(props, draft, model);
  const input = useComposerInputState(draft.prompt);
  const drag = useComposerDragState();
  const mobile = useMobileComposer(props.forceExpandedOnMobile, input);
  const editing = useComposerPromptEditing(props, draft, status, input);

  const menu = useComposerCommandMenu(props, model, input);
  useSyncDraftRefs(props, draft, input);
  useMenuHighlightSync(menu, input);
  usePendingAnswerSync(props, status, input);
  useResetOnThreadChange(props, input, drag);
  const footerLayout = useComposerFooterLayout(props, draft.prompt, status);
  usePersistComposerImages(props.composerDraftTarget, draft.composerImages);

  const selection = useComposerMenuSelection({
    editing,
    input,
    menu,
    attachFromPickerRef,
    onNewThread: props.onNewThread,
    openModelPicker,
  });
  const submit = useComposerSubmit({ props, model, status, mobile, pendingImageCompressionsRef });
  const stash = usePromptStash({
    props,
    draft,
    status,
    input,
    composerMenuOpen: menu.composerMenuOpen,
    isComposerModelPickerOpen,
  });
  const overlays = { isComposerModelPickerOpen, isStashMenuOpen: stash.isStashMenuOpen };
  useRunningTurnShortcuts({ props, model, status, submit, ...overlays });
  const onComposerCommandKey = makeCommandKeyHandler({
    props,
    status,
    editing,
    menu,
    selection,
    submit,
    submitKey,
    ...overlays,
  });

  const images = useComposerImages({ props, draft, model, editing, pendingImageCompressionsRef });
  const onComposerPaste = useComposerFileInsert({
    props,
    attachmentSupport: model.attachmentSupport,
    editing,
    images,
    attachFromPickerRef,
  });
  const mentionDrop = useComposerMentionDrop(drag, editing);
  const scheduleComposerCollapseCheck = useMobileComposerCollapse(mobile);
  useComposerHandle({
    props,
    draft,
    model,
    status,
    input,
    editing,
    isComposerModelPickerOpen,
    setIsComposerModelPickerOpen,
  });

  const onInterruptPrimaryAction = useCallback(() => {
    void onInterrupt();
  }, [onInterrupt]);
  const onImplementPlanInNewThreadPrimaryAction = useCallback(() => {
    void onImplementPlanInNewThread();
  }, [onImplementPlanInNewThread]);

  return {
    props,
    draft,
    model,
    status,
    input,
    editing,
    menu,
    selection,
    stash,
    mobile,
    mentionDrop,
    footerLayout,
    showMobilePendingAnswerActions:
      mobile.isMobileViewport &&
      !mobile.isComposerCollapsedMobile &&
      status.pendingPrimaryAction !== null,
    isComposerModelPickerOpen,
    setIsComposerModelPickerOpen,
    submitComposer: submit.submitComposer,
    onComposerCommandKey,
    onComposerPaste,
    openComposerImage: images.openComposerImage,
    scheduleComposerCollapseCheck,
    onInterruptPrimaryAction,
    onImplementPlanInNewThreadPrimaryAction,
  };
}
