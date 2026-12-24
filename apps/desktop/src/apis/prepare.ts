/** A request with everything filled in: variables, headers and auth from around it, and its body as bytes. */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";

import { VARIABLE, type Body, type HeaderPair, type RequestDraft } from "@oren/api-client";

import { mimeType } from "./mimeTypes.js";
import { headerOf, type PreparedRequest } from "./httpSend.js";
import { authFor, fillerFor, mergedHeaders, type Fill, type RequestScope } from "./scopes.js";
import { FILES } from "./yamlRows.js";

/** The URL with its `:names` and variables filled in. */
export function filledUrl(draft: RequestDraft, fill: Fill, scheme = "http"): string {
  // `{{…}}` in a value is filled first: encoded, it would no longer be a variable.
  const withPaths = draft.pathParams.reduce((url, { name, value }) => {
    if (name === "" || value === "") return url;
    const [path = "", ...rest] = url.split(/(?=[?#])/);
    const filled = path.replace(new RegExp(`(?<=/):${RegExp.escape(name)}(?=/|$)`, "g"), () => encodeURIComponent(fill(value)));
    return [filled, ...rest].join("");
  }, draft.url);
  const url = fill(withPaths).trim();
  if (url === "") throw new Error("Enter a URL first.");
  const unfilled = [...url.matchAll(VARIABLE)][0]?.[1];
  if (unfilled !== undefined) throw new Error(`Nothing sets {{${unfilled}}}. Choose an environment, or add the variable.`);
  const whole = url.includes("://") ? url : `${scheme}://${url}`;
  if (!URL.canParse(whole)) throw new Error(`${whole} isn't a URL.`);
  return new URL(whole).href;
}

export function filledHeaders(scope: RequestScope, draft: RequestDraft, fill: Fill): HeaderPair[] {
  const headers = mergedHeaders(scope, draft, fill);
  if (headerOf(headers, "authorization") !== undefined) return headers;
  const auth = authFor(scope, draft.auth);
  if (auth.mode === "bearer" && fill(auth.token) !== "") headers.push(["Authorization", `Bearer ${fill(auth.token)}`]);
  if (auth.mode === "basic") headers.push(["Authorization", `Basic ${Buffer.from(`${fill(auth.username)}:${fill(auth.password)}`).toString("base64")}`]);
  return headers;
}

export async function prepareRequest(scope: RequestScope, draft: RequestDraft): Promise<PreparedRequest> {
  const fill = fillerFor(scope, draft.variables);
  const url = filledUrl(draft, fill);
  const headers = filledHeaders(scope, draft, fill);
  const body = await encodeBody(draft.body, fill, scope.root);
  if (body && headerOf(headers, "content-type") === undefined) headers.push(["Content-Type", body.contentType]);
  return { method: draft.method.toUpperCase(), url, headers, body: body?.bytes ?? null };
}

interface EncodedBody {
  readonly bytes: Buffer;
  readonly contentType: string;
}

async function encodeBody(body: Body, fill: Fill, root: string): Promise<EncodedBody | null> {
  const text = (value: string, contentType: string) => ({ bytes: Buffer.from(value), contentType });
  switch (body.mode) {
    case "json":
      return text(fill(body.json), "application/json");
    case "text":
      return text(fill(body.text), "text/plain");
    case "xml":
      return text(fill(body.xml), "application/xml");
    case "graphql":
      return text(graphqlPayload(fill(body.query), fill(body.queryVariables)), "application/json");
    case "form-urlencoded":
      return text(new URLSearchParams(filledPairs(body.form, fill)).toString(), "application/x-www-form-urlencoded");
    case "multipart-form":
      return multipart(body.multipart, fill, root);
    case "file":
      return body.filePath === "" ? null : fileBody(body, fill, root);
    default:
      return null;
  }
}

function graphqlPayload(query: string, variables: string): string {
  if (variables.trim() === "") return JSON.stringify({ query });
  try {
    return JSON.stringify({ query, variables: JSON.parse(variables) as unknown });
  } catch {
    throw new Error("The GraphQL variables aren't valid JSON.");
  }
}

function filledPairs(rows: Body["form"], fill: Fill): [string, string][] {
  return rows.filter(({ enabled, name }) => enabled && name !== "").map(({ name, value }) => [fill(name), fill(value)]);
}

/** Paths in a collection are from its root, so they work in every clone. */
export function resolveFile(path: string, root: string): string {
  if (isAbsolute(path)) return path;
  return path.startsWith("~/") ? join(homedir(), path.slice(2)) : join(root, path);
}

async function readBytes(path: string, root: string): Promise<{ readonly name: string; readonly bytes: Buffer }> {
  const file = resolveFile(path, root);
  const bytes = await readFile(file).catch(() => {
    throw new Error(`Can't read the file ${file}.`);
  });
  return { name: basename(file), bytes };
}

async function fileBody({ filePath, fileContentType }: Body, fill: Fill, root: string): Promise<EncodedBody> {
  const { name, bytes } = await readBytes(fill(filePath), root);
  return { bytes, contentType: fill(fileContentType) || mimeType(name) };
}

/** Quotes and line ends in a name would end the header early. */
function quoted(name: string): string {
  return name.replaceAll('"', "%22").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

async function multipart(rows: Body["multipart"], fill: Fill, root: string): Promise<EncodedBody> {
  const boundary = `----oren${randomUUID().replaceAll("-", "")}`;
  const parts: Buffer[] = [];
  const add = (disposition: string, contentType: string | null, bytes: Buffer) => {
    const type = contentType === null ? "" : `Content-Type: ${contentType}\r\n`;
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; ${disposition}\r\n${type}\r\n`), bytes, Buffer.from("\r\n"));
  };
  for (const { name, value, contentType = "" } of rows.filter((row) => row.enabled && row.name !== "")) {
    const label = `name="${quoted(fill(name))}"`;
    const files = FILES.exec(fill(value))?.[1];
    if (files === undefined) add(label, contentType || null, Buffer.from(fill(value)));
    for (const path of files?.split("|").filter(Boolean) ?? []) {
      const file = await readBytes(path, root);
      add(`${label}; filename="${quoted(file.name)}"`, contentType || mimeType(file.name), file.bytes);
    }
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { bytes: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}
