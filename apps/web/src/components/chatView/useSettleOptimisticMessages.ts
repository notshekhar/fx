import { useEffect } from "react";
import { collectUserMessageBlobPreviewUrls, revokeUserMessagePreviewUrls } from "../ChatView.logic";
import type { ThreadSource } from "./useThreadSource";
import type { ActiveThreadState } from "./useActiveThread";
import type { TurnDispatch } from "./useTurnDispatch";
import type { OptimisticMessages } from "./useOptimisticMessages";
import type { AttachmentPreviews } from "./useAttachmentPreviews";
import type { ExpandedImageState } from "./useExpandedImage";

/** Drops optimistic messages once the server has them, and all of them when the thread changes. */
export function useSettleOptimisticMessages({
  route,
  thread,
  dispatch,
  optimistic,
  previews,
  image,
}: {
  route: ThreadSource;
  thread: ActiveThreadState;
  dispatch: TurnDispatch;
  optimistic: OptimisticMessages;
  previews: AttachmentPreviews;
  image: ExpandedImageState;
}) {
  const { draftId, threadId } = route;
  const { activeThread } = thread;
  const { resetLocalDispatch } = dispatch;
  const { optimisticUserMessages, setOptimisticUserMessages } = optimistic;
  const { handoffAttachmentPreviews } = previews;
  const { setExpandedImage } = image;

  useEffect(() => {
    if (!activeThread?.id) return;
    if (activeThread.messages.length === 0) {
      return;
    }
    const serverIds = new Set(activeThread.messages.map((message) => message.id));
    const removedMessages = optimisticUserMessages.filter((message) => serverIds.has(message.id));
    if (removedMessages.length === 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      setOptimisticUserMessages((existing) =>
        existing.filter((message) => !serverIds.has(message.id)),
      );
    }, 0);
    for (const removedMessage of removedMessages) {
      const previewUrls = collectUserMessageBlobPreviewUrls(removedMessage);
      if (previewUrls.length > 0) {
        handoffAttachmentPreviews(removedMessage.id, previewUrls);
        continue;
      }
      revokeUserMessagePreviewUrls(removedMessage);
    }
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    activeThread?.id,
    activeThread?.messages,
    handoffAttachmentPreviews,
    optimisticUserMessages,
    setOptimisticUserMessages,
  ]);

  useEffect(() => {
    setOptimisticUserMessages((existing) => {
      for (const message of existing) {
        revokeUserMessagePreviewUrls(message);
      }
      return [];
    });
    resetLocalDispatch();
    setExpandedImage(null);
  }, [draftId, resetLocalDispatch, threadId, setExpandedImage, setOptimisticUserMessages]);
}
