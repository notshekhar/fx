import type { ScopedThreadRef } from "@loop/contracts";
import { isAtomCommandInterrupted } from "@loop/runtime/state/runtime";
import type { MouseEvent as ReactMouseEvent, ReactNode, ComponentProps } from "react";
import {
  resolveExternalWebLinkHost,
  showExternalLinkContextMenu,
} from "../chat/externalLinkContextMenu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { readLocalApi } from "../../localApi";
import { writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { isPreviewSupportedInRuntime } from "../../previewStateStore";
import { MarkdownExternalLinkContent } from "./ExternalLinkContent";
import { reportMarkdownActionFailure } from "./actionFailure";
import { handleMarkdownFragmentClick } from "./fragmentLinks";
import type { MarkdownLinkActions } from "./useMarkdownLinkActions";

function showWebLinkMenu(
  event: ReactMouseEvent<HTMLAnchorElement>,
  href: string,
  openExternalLinkInPreview: MarkdownLinkActions["openExternalLinkInPreview"],
) {
  event.preventDefault();
  event.stopPropagation();
  const api = readLocalApi();
  if (!api) return;
  void showExternalLinkContextMenu({
    href,
    position: { x: event.clientX, y: event.clientY },
    showContextMenu: (items, position) => api.contextMenu.show(items, position),
    openInPreview: async (target) => {
      const result = await openExternalLinkInPreview(target);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        reportMarkdownActionFailure(
          { operation: "open-link-in-preview", target },
          result.cause,
        );
      }
    },
    openExternal: (target) => api.shell.openExternal(target),
    copyLink: (target) => writeTextToClipboard(target, "link"),
    reportFailure: (operation, cause) => {
      reportMarkdownActionFailure({ operation, target: href }, cause);
    },
  });
}

interface MarkdownWebLinkProps
  extends Pick<MarkdownLinkActions, "openExternalLinkInPreview" | "followWebLink"> {
  anchorProps: ComponentProps<"a">;
  href: string | undefined;
  /** The link's text when it is only text, so a long URL can break anywhere. */
  plainText: string | null;
  threadRef: ScopedThreadRef | undefined;
  children: ReactNode;
}

/** Any link that is not a file: a web page, or a place in the same document. */
export function MarkdownWebLink({
  anchorProps,
  href,
  plainText,
  threadRef,
  openExternalLinkInPreview,
  followWebLink,
  children,
}: MarkdownWebLinkProps) {
  const faviconHost = resolveExternalWebLinkHost(href);
  const isSameDocumentLink = href?.startsWith("#") ?? false;
  const onClick = anchorProps.onClick;
  const canOpenInPreview = Boolean(threadRef) && isPreviewSupportedInRuntime();
  const link = (
    <a
      {...anchorProps}
      href={href}
      target={isSameDocumentLink ? undefined : "_blank"}
      rel={isSameDocumentLink ? undefined : "noopener noreferrer"}
      onClick={(event) => {
        onClick?.(event);
        if (isSameDocumentLink && href) {
          handleMarkdownFragmentClick(event, href);
          return;
        }
        if (href) followWebLink(event, href);
      }}
      onContextMenu={(event) => {
        if (!canOpenInPreview || !href || !faviconHost) return;
        showWebLinkMenu(event, href, openExternalLinkInPreview);
      }}
    >
      {faviconHost ? (
        <MarkdownExternalLinkContent host={faviconHost} plainText={plainText}>
          {children}
        </MarkdownExternalLinkContent>
      ) : (
        children
      )}
    </a>
  );
  if (!faviconHost || !href) {
    return link;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipPopup
        side="top"
        className="max-w-[min(36rem,calc(100vw-2rem))] whitespace-normal leading-tight wrap-anywhere"
      >
        {href}
      </TooltipPopup>
    </Tooltip>
  );
}
