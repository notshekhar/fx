/** The parts of a URL worth telling apart, for colouring it. */
import { VARIABLE } from "@oren/api-client";

export type UrlPartKind = "mark" | "path-param" | "query-name" | "query-value";

export interface UrlPart {
  readonly from: number;
  readonly to: number;
  readonly kind: UrlPartKind;
}

function queryParts(query: string, start: number): UrlPart[] {
  let at = start;
  return query.split("&").flatMap((pair, index): UrlPart[] => {
    if (index > 0) at += 1;
    const from = at;
    at += pair.length;
    const [name = ""] = pair.split("=", 1);
    const equals = from + name.length;
    return [
      { from: from - 1, to: from, kind: "mark" },
      { from, to: equals, kind: "query-name" },
      { from: equals, to: Math.min(equals + 1, at), kind: "mark" },
      { from: equals + 1, to: at, kind: "query-value" },
    ];
  });
}

/** In order, and only the parts that aren't plain text. */
export function urlParts(url: string): UrlPart[] {
  // What stands inside a variable isn't part of the URL's own grammar.
  const plain = url.replace(VARIABLE, (whole) => "v".repeat(whole.length));
  const hash = plain.includes("#") ? plain.indexOf("#") : plain.length;
  const query = plain.slice(0, hash).includes("?") ? plain.indexOf("?") : hash;
  const scheme = /^[a-z][\w+.-]*:\/\//i.exec(plain)?.[0].length ?? 0;
  const params = [...plain.slice(0, query).matchAll(/(?<=\/):[A-Za-z_][\w-]*/g)];
  return [
    { from: 0, to: scheme, kind: "mark" } as const,
    ...params.map(({ index, 0: name }) => ({ from: index, to: index + name.length, kind: "path-param" }) as const),
    ...(query < hash ? queryParts(plain.slice(query + 1, hash), query + 1) : []),
    { from: hash, to: plain.length, kind: "mark" } as const,
  ].filter(({ from, to }) => from < to);
}
