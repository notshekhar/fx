/**
 * Whether a git host (GitHub, GitLab, …) can be used right now, read from the
 * environment's source-control scan. The clone list in the command palette and
 * the publish dialog both ask this, so they always agree.
 */
import type { SourceControlProviderDiscoveryItem, SourceControlProviderKind } from "@loop/contracts";
import * as Option from "effect/Option";

export interface SourceControlReadiness {
  readonly ready: boolean;
  readonly hint: string | null;
  /**
   * False when the scan came back without this host: oren's core has no way to
   * act on it, so "Setup Required" would promise a setup that does not exist.
   * Unsupported hosts are hidden, not offered.
   */
  readonly supported: boolean;
}

const RESCAN_HINT = "Provider status unavailable. Open Settings -> Source Control and rescan.";

/**
 * `providers` is null until a scan has answered — then every host is shown as
 * not ready yet rather than hidden, since nothing is known either way.
 */
export function sourceControlReadiness(
  kind: SourceControlProviderKind,
  providers: ReadonlyArray<SourceControlProviderDiscoveryItem> | null,
): SourceControlReadiness {
  if (providers === null) return { ready: false, hint: RESCAN_HINT, supported: true };
  const provider = providers.find((candidate) => candidate.kind === kind);
  if (!provider) return { ready: false, hint: null, supported: false };
  if (provider.status !== "available") {
    return { ready: false, hint: provider.installHint, supported: true };
  }
  if (provider.auth.status === "unauthenticated") {
    return {
      ready: false,
      hint:
        Option.getOrNull(provider.auth.detail) ??
        `${provider.label} is not authenticated. Open Settings -> Source Control for setup guidance.`,
      supported: true,
    };
  }
  return { ready: true, hint: null, supported: true };
}
