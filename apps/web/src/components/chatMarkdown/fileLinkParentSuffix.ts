import { useMemo } from "react";
import { resolveInlineCodeFileLinkMeta, resolveMarkdownFileLinkMeta } from "../../markdown-links";
import {
  extractInlineCodeSpans,
  extractMarkdownLinkHrefs,
  normalizeMarkdownLinkHrefKey,
} from "./fileLinkMeta";

function pathParentSegments(path: string): string[] {
  const normalized = path.replaceAll("\\", "/");
  const segments = normalized.split("/").filter((segment) => segment.length > 0);
  return segments.slice(0, -1);
}

/** How many parent folders it takes to tell `filePath` from the others with its name. */
function minUniqueDepth(
  filePath: string,
  uniquePaths: ReadonlyArray<string>,
  parentSegmentsByPath: ReadonlyMap<string, string[]>,
): number {
  const segments = parentSegmentsByPath.get(filePath) ?? [];
  for (let depth = 1; depth <= segments.length; depth += 1) {
    const candidate = segments.slice(-depth).join("/");
    const collision = uniquePaths.some((otherPath) => {
      if (otherPath === filePath) return false;
      const otherSegments = parentSegmentsByPath.get(otherPath) ?? [];
      return otherSegments.slice(-depth).join("/") === candidate;
    });
    if (!collision) return depth;
  }
  return segments.length;
}

function buildFileLinkParentSuffixByPath(filePaths: ReadonlyArray<string>): Map<string, string> {
  const groups = new Map<string, Set<string>>();
  for (const filePath of filePaths) {
    const pathSegments = filePath
      .replaceAll("\\", "/")
      .split("/")
      .filter((segment) => segment.length > 0);
    const basename = pathSegments[pathSegments.length - 1];
    if (!basename) continue;
    const group = groups.get(basename) ?? new Set<string>();
    group.add(filePath);
    groups.set(basename, group);
  }

  const suffixByPath = new Map<string, string>();
  for (const group of groups.values()) {
    const uniquePaths = [...group];
    if (uniquePaths.length < 2) continue;

    const parentSegmentsByPath = new Map(
      uniquePaths.map((filePath) => [filePath, pathParentSegments(filePath)]),
    );

    for (const filePath of uniquePaths) {
      const segments = parentSegmentsByPath.get(filePath) ?? [];
      if (segments.length === 0) continue;
      const depth = minUniqueDepth(filePath, uniquePaths, parentSegmentsByPath);
      const suffixDepth = Math.min(segments.length, Math.max(depth, 2));
      suffixByPath.set(filePath, segments.slice(-suffixDepth).join("/"));
    }
  }

  return suffixByPath;
}

/** The parent-folder hints for every file link in the message, kept as the
 * same Map until the set of linked files itself changes. */
export function useFileLinkParentSuffixByPath(text: string, cwd: string | undefined) {
  const filePaths = useMemo(() => {
    const paths = new Set<string>();
    for (const href of extractMarkdownLinkHrefs(text)) {
      const meta = resolveMarkdownFileLinkMeta(normalizeMarkdownLinkHrefKey(href), cwd);
      if (meta) paths.add(meta.filePath);
    }
    for (const span of extractInlineCodeSpans(text)) {
      const meta = resolveInlineCodeFileLinkMeta(span, cwd);
      if (meta) paths.add(meta.filePath);
    }
    return [...paths].join("\u0000");
  }, [cwd, text]);
  return useMemo(
    () => buildFileLinkParentSuffixByPath(filePaths.length === 0 ? [] : filePaths.split("\u0000")),
    [filePaths],
  );
}
