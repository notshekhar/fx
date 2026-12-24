/** A pasted `curl` command as a request, the way browsers' "Copy as cURL" writes them. */
import { EMPTY_BODY, EMPTY_DRAFT, NO_AUTH, row, withUrl, type Auth, type Body, type RequestDraft, type Row } from "@oren/api-client";

/** The command's words, with the shell's quoting undone. */
export function shellWords(command: string): string[] {
  const text = command.replace(/\\\r?\n/g, " ");
  const words: string[] = [];
  // Each word is a run of quoted and bare pieces.
  for (const [word] of text.matchAll(/(?:\$?'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|\\[\s\S]|[^\s'"\\])+/g)) {
    words.push(word.replace(/\$'((?:\\[\s\S]|[^'\\])*)'|'([^']*)'|"((?:\\[\s\S]|[^"\\])*)"|\\([\s\S])/g, (_, ansi?: string, single?: string, double?: string, escaped?: string) =>
      ansi !== undefined ? unescapeAnsi(ansi) : single ?? double?.replace(/\\(["\\$`])/g, "$1") ?? escaped ?? "",
    ));
  }
  return words;
}

const ANSI: Readonly<Record<string, string>> = { n: "\n", r: "\r", t: "\t", "0": "\0" };

function unescapeAnsi(text: string): string {
  return text.replace(/\\(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g, (_, unicode?: string, hex?: string, other = "") => {
    const code = unicode ?? hex;
    return code === undefined ? (ANSI[other] ?? other) : String.fromCharCode(Number.parseInt(code, 16));
  });
}

/** Options that take a value but say nothing about the request. */
const IGNORED_WITH_VALUE = new Set(["-o", "--output", "-m", "--max-time", "--connect-timeout", "-w", "--write-out", "--retry", "-c", "--cookie-jar", "-x", "--proxy", "--cacert", "--cert", "--key", "--resolve"]);
const LONG: Readonly<Record<string, string>> = {
  "-X": "--request", "-H": "--header", "-d": "--data", "-F": "--form", "-u": "--user", "-A": "--user-agent", "-e": "--referer", "-b": "--cookie", "-G": "--get", "-I": "--head",
};

class CurlCommand {
  url = "";
  method = "";
  readonly headers: Row[] = [];
  readonly data: string[] = [];
  readonly form: Row[] = [];
  auth: Auth = { ...NO_AUTH, mode: "inherit" };
  asQuery = false;
  file = "";

  take(option: string, next: () => string): void {
    switch (option) {
      case "--request": this.method = next().toUpperCase(); break;
      case "--url": this.url = next(); break;
      case "--header": this.#header(next()); break;
      case "--user-agent": this.headers.push(row("User-Agent", next())); break;
      case "--referer": this.headers.push(row("Referer", next())); break;
      case "--cookie": this.headers.push(row("Cookie", next())); break;
      case "--data": case "--data-ascii": case "--data-raw": this.data.push(next()); break;
      case "--data-binary": this.#binary(next()); break;
      case "--data-urlencode": this.data.push(encoded(next())); break;
      case "--json": this.data.push(next()); this.headers.push(row("Content-Type", "application/json")); break;
      case "--form": case "--form-string": this.#part(next()); break;
      case "--user": this.#user(next()); break;
      case "--get": this.asQuery = true; break;
      case "--head": this.method = "HEAD"; break;
      default: if (IGNORED_WITH_VALUE.has(option)) next();
    }
  }

  #header(line: string): void {
    const [name = "", ...value] = line.split(":");
    const text = value.join(":").trim();
    const token = name.toLowerCase() === "authorization" ? /^Bearer (.+)$/i.exec(text)?.[1] : undefined;
    if (token) this.auth = { ...NO_AUTH, mode: "bearer", token };
    else this.headers.push(row(name.trim(), text));
  }

  #binary(value: string): void {
    if (value.startsWith("@")) this.file = value.slice(1);
    else this.data.push(value);
  }

  #part(value: string): void {
    const [name = "", ...rest] = value.split("=");
    const text = rest.join("=");
    this.form.push(row(name, text.startsWith("@") ? `@file(${text.slice(1).split(";", 1)[0]})` : text));
  }

  #user(value: string): void {
    const [username = "", ...password] = value.split(":");
    this.auth = { ...NO_AUTH, mode: "basic", username, password: password.join(":") };
  }
}

function encoded(value: string): string {
  const [name = "", ...rest] = value.split("=");
  return rest.length === 0 ? encodeURIComponent(name) : `${name}=${encodeURIComponent(rest.join("="))}`;
}

function read(words: readonly string[]): CurlCommand {
  const command = new CurlCommand();
  const left = [...words];
  const next = () => left.shift() ?? "";
  while (left.length > 0) {
    const word = next();
    const [, long, value] = /^(--[\w-]+)=(.*)$/s.exec(word) ?? [];
    const [, short, attached] = /^(-[XHdFuAeb])(.+)$/s.exec(word) ?? [];
    if (long) command.take(long, () => value!);
    else if (short) command.take(LONG[short]!, () => attached!);
    else if (word.startsWith("-")) command.take(LONG[word] ?? word, next);
    else command.url ||= word;
  }
  return command;
}

function decodedPairs(text: string): Row[] {
  return [...new URLSearchParams(text)].map(([name, value]) => row(name, value));
}

function bodyOf({ data, form, file, headers }: CurlCommand): Body {
  if (form.length > 0) return { ...EMPTY_BODY, mode: "multipart-form", multipart: form };
  if (file !== "") return { ...EMPTY_BODY, mode: "file", filePath: file };
  if (data.length === 0) return EMPTY_BODY;
  const text = data.join("&");
  const type = headers.find(({ name }) => name.toLowerCase() === "content-type")?.value.toLowerCase() ?? "";
  if (type.includes("json") || /^\s*[{[]/.test(text)) return { ...EMPTY_BODY, mode: "json", json: pretty(text) };
  if (type.includes("xml")) return { ...EMPTY_BODY, mode: "xml", xml: text };
  if (type === "" || type.includes("urlencoded")) return { ...EMPTY_BODY, mode: "form-urlencoded", form: decodedPairs(text) };
  return { ...EMPTY_BODY, mode: "text", text };
}

function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function importCurl(text: string): RequestDraft {
  const [program, ...words] = shellWords(text.trim().replace(/^\$\s+/, ""));
  if (program !== "curl") throw new Error("Paste a command that starts with curl.");
  const command = read(words);
  if (command.url === "") throw new Error("There is no URL in that command.");
  const url = command.asQuery && command.data.length > 0 ? `${command.url}${command.url.includes("?") ? "&" : "?"}${command.data.join("&")}` : command.url;
  if (command.asQuery) command.data.length = 0;
  const body = bodyOf(command);
  const path = /^(?:\w+:\/\/)?[^/?#]*([^?#]*)/.exec(url)?.[1] ?? "";
  const draft: RequestDraft = {
    ...EMPTY_DRAFT,
    name: path.split("/").filter(Boolean).join(" ") || "Imported request",
    method: command.method || (body.mode === "none" ? "GET" : "POST"),
    headers: command.headers,
    auth: command.auth,
    body,
  };
  return withUrl(draft, url);
}
