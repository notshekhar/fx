/** What a response's body is, and the ways it can be shown. */
import type { ApiResponse } from "@oren/api-client";

import { formatJson, parseJson } from "~/api/json";
import { formatXml } from "~/api/xml";

import type { EditorLanguage } from "../editor/languages";

export type BodyView = "tree" | "pretty" | "raw" | "preview";

export interface BodyKind {
  readonly language: EditorLanguage;
  /** The first is the one shown until another is picked. */
  readonly views: readonly BodyView[];
}

export function bodyKind({ contentType, text }: Pick<ApiResponse, "contentType" | "text">): BodyKind {
  const type = contentType.toLowerCase();
  if (text === null) return { language: "text", views: type.startsWith("image/") ? ["preview"] : [] };
  // Many servers say text/plain, or nothing, about JSON.
  if (type.includes("json") || (/^\s*[{[]/.test(text) && parseJson(text) !== undefined)) return { language: "json", views: ["pretty", "tree", "raw"] };
  if (type.includes("html")) return { language: "xml", views: ["preview", "pretty", "raw"] };
  if (type.includes("svg")) return { language: "xml", views: ["preview", "pretty", "raw"] };
  if (type.includes("xml") || /^\s*<[!?a-z]/i.test(text)) return { language: "xml", views: ["pretty", "raw"] };
  return { language: type.includes("javascript") ? "javascript" : "text", views: ["raw"] };
}

export function prettyText(text: string, language: EditorLanguage): string {
  if (language === "json") return formatJson(text);
  return language === "xml" ? formatXml(text) : text;
}

const ENDINGS: Readonly<Record<string, string>> = {
  "application/json": "json",
  "text/html": "html",
  "text/csv": "csv",
  "application/pdf": "pdf",
  "application/zip": "zip",
  "image/svg+xml": "svg",
  "image/jpeg": "jpg",
};

/** The name to save a body under: the URL's last part, with an ending that fits. */
export function fileNameFor({ url, contentType }: Pick<ApiResponse, "url" | "contentType">): string {
  const last = /([^/?#]+)\/?(?:[?#]|$)/.exec(url.replace(/^\w+:\/\/[^/]+/, ""))?.[1] ?? "response";
  if (/\.\w{1,5}$/.test(last)) return last;
  const type = contentType.split(";", 1)[0]!.trim().toLowerCase();
  const ending = ENDINGS[type] ?? (type.startsWith("image/") ? type.slice("image/".length) : "txt");
  return `${last}.${ending}`;
}
