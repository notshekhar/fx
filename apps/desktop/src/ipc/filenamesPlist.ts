/** Parsing macOS's copied-files list (NSFilenamesPboardType); no Electron, so it tests under bun. */

/** The plist macOS writes for copied files: `<string>/path</string>` per file. */
export function pathsFromFilenamesPlist(plist: string): string[] {
  const paths: string[] = [];
  for (const match of plist.matchAll(/<string>([^<]*)<\/string>/g)) {
    const path = decodeXml(match[1] ?? "");
    if (path) paths.push(path);
  }
  return paths;
}

function decodeXml(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

