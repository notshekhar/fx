/** A request, filled in, as something to paste elsewhere. */
import type { CopyFormat, SentRequest } from "@oren/api-client";

/** One shell word, whatever is in it. */
function shell(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

const LINE = " \\\n  ";

function curl({ method, url, headers, body }: SentRequest): string {
  const parts = [method === "GET" ? `curl ${shell(url)}` : `curl -X ${method} ${shell(url)}`, ...headers.map(([name, value]) => `-H ${shell(`${name}: ${value}`)}`)];
  if (body) parts.push(`--data-raw ${shell(body)}`);
  return parts.join(LINE);
}

function httpie({ method, url, headers, body }: SentRequest): string {
  const command = ["http", method, shell(url), ...headers.map(([name, value]) => shell(`${name}:${value}`))].join(LINE);
  return body ? `printf %s ${shell(body)} | ${command}` : command;
}

/** An indented `{ … }` of headers; its strings are the same in JavaScript and Python. */
function headerLines(headers: SentRequest["headers"], open: string, indent: string): string[] {
  if (headers.length === 0) return [];
  return [`${indent}${open}`, ...headers.map(([name, value]) => `${indent}  ${JSON.stringify(name)}: ${JSON.stringify(value)},`), `${indent}},`];
}

function fetchCall({ method, url, headers, body }: SentRequest): string {
  return [
    `await fetch(${JSON.stringify(url)}, {`,
    `  method: ${JSON.stringify(method)},`,
    ...headerLines(headers, "headers: {", "  "),
    ...(body ? [`  body: ${JSON.stringify(body)},`] : []),
    "});",
  ].join("\n");
}

function python({ method, url, headers, body }: SentRequest): string {
  return [
    "import requests",
    "",
    "response = requests.request(",
    `    ${JSON.stringify(method)},`,
    `    ${JSON.stringify(url)},`,
    ...headerLines(headers, "headers={", "    "),
    ...(body ? [`    data=${JSON.stringify(body)}.encode(),`] : []),
    ")",
    "print(response.status_code)",
    "print(response.text)",
  ].join("\n");
}

function raw({ method, url, headers, body }: SentRequest): string {
  const { pathname, search, host } = new URL(url);
  const lines = [`${method} ${pathname}${search} HTTP/1.1`, `Host: ${host}`, ...headers.map(([name, value]) => `${name}: ${value}`)];
  return [...lines, "", body ?? ""].join("\r\n");
}

const WRITERS: Readonly<Record<CopyFormat, (request: SentRequest) => string>> = {
  curl, fetch: fetchCall, python, httpie, http: raw, url: ({ url }) => url,
};

export function copyAs(request: SentRequest, format: CopyFormat): string {
  return WRITERS[format](request);
}
