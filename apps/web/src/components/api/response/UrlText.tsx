/** A URL to read, in the colours the URL field has. */
import type { ReactNode } from "react";

import { type UrlPartKind, urlParts } from "~/api/urlParts";

const TONES: Readonly<Record<UrlPartKind, string>> = {
  mark: "text-muted-foreground",
  "path-param": "text-chip-orange-foreground",
  "query-name": "text-chip-blue-foreground",
  "query-value": "text-chip-green-foreground",
};

export function UrlText({ url }: { url: string }) {
  const pieces: ReactNode[] = [];
  let at = 0;
  for (const { from, to, kind } of urlParts(url)) {
    pieces.push(url.slice(at, from), <span key={from} className={TONES[kind]}>{url.slice(from, to)}</span>);
    at = to;
  }
  return <span className="break-all">{pieces}{url.slice(at)}</span>;
}
