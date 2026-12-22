import { useEffect } from "react";
import { useEnvironment, useEnvironmentHttpBaseUrl } from "~/state/environments";
import { selectPreviewUrlHistory, usePreviewUrlHistoryStore } from "~/previewUrlHistoryStore";
import { formatPreviewUrl } from "../previewUrlPresentation";
import type { EnvironmentId, PreviewSessionSnapshot } from "@loop/contracts";

/** What the address bar shows: the page's URL, its friendlier form, and the pages visited before. */
export function usePreviewAddress(
  environmentId: EnvironmentId,
  navStatus: PreviewSessionSnapshot["navStatus"],
) {
  const environment = useEnvironment(environmentId);
  const environmentHttpBaseUrl = useEnvironmentHttpBaseUrl(environmentId);
  const url = navStatus._tag === "Idle" ? "" : navStatus.url;
  const displayUrl =
    url && environment && environmentHttpBaseUrl
      ? (formatPreviewUrl({
          url,
          environmentLabel: environment.label,
          environmentHttpBaseUrl,
        }) ?? undefined)
      : undefined;

  // Address-bar history. Only pages that actually loaded are remembered, so a
  // typo can't come back as a suggestion, and the title comes along for free.
  const urlHistory = usePreviewUrlHistoryStore((state) =>
    selectPreviewUrlHistory(state.byEnvironmentId, environmentId),
  );
  const recordUrlVisit = usePreviewUrlHistoryStore((state) => state.recordVisit);
  const visitedUrl = navStatus._tag === "Success" ? navStatus.url : null;
  const visitedTitle = navStatus._tag === "Success" ? navStatus.title : "";
  useEffect(() => {
    if (!visitedUrl) return;
    recordUrlVisit(environmentId, { url: visitedUrl, title: visitedTitle });
  }, [recordUrlVisit, environmentId, visitedTitle, visitedUrl]);

  return { url, displayUrl, urlHistory };
}
