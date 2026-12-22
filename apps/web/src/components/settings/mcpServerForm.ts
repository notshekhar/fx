/**
 * The add/edit form behind Settings → MCP servers: its state, how a saved
 * server fills it, and how it turns back into what core takes.
 *
 * Arguments are one text field read the way a shell reads a command line:
 * whitespace (spaces or new lines) separates them, and single or double
 * quotes keep one that has spaces in it. So both
 * `-y @modelcontextprotocol/server-filesystem "/Users/me/My Files"` and one
 * argument per line work.
 */
import {
  RESERVED_MCP_SERVER_NAME,
  type McpServer,
  type McpServerInput,
  type McpTransport,
  type NameValue,
} from "../../loop/mcp";

export interface McpFormPair {
  /** Keys the row in the list; never sent. */
  readonly key: string;
  readonly name: string;
  readonly value: string;
  /** The name core saved this row's value under; null for a new row. */
  readonly savedName: string | null;
}

export interface McpServerForm {
  readonly name: string;
  readonly transport: McpTransport;
  readonly command: string;
  readonly args: string;
  readonly env: readonly McpFormPair[];
  readonly url: string;
  readonly headers: readonly McpFormPair[];
}

export const EMPTY_MCP_FORM: McpServerForm = {
  name: "",
  transport: "stdio",
  command: "",
  args: "",
  env: [],
  url: "",
  headers: [],
};

let pairKeys = 0;

export function newPair(): McpFormPair {
  pairKeys += 1;
  return { key: `pair-${pairKeys}`, name: "", value: "", savedName: null };
}

/**
 * Whether a blank value keeps the saved one: core matches by name, so a row
 * that was renamed has nothing saved under its new name.
 */
export function keepsSavedValue(pair: McpFormPair): boolean {
  return pair.savedName !== null && pair.savedName === pair.name.trim();
}

function savedPairs(pairs: readonly NameValue[]): McpFormPair[] {
  return pairs.map((pair) => ({ ...newPair(), name: pair.name, savedName: pair.name }));
}

/** A saved server, ready to edit. Secret values stay blank: core never sends them. */
export function formFromServer(server: McpServer): McpServerForm {
  if (server.transport === "stdio") {
    return {
      ...EMPTY_MCP_FORM,
      name: server.name,
      transport: "stdio",
      command: server.command,
      args: formatArgs(server.args),
      env: savedPairs(server.env),
    };
  }
  return {
    ...EMPTY_MCP_FORM,
    name: server.name,
    transport: server.transport,
    url: server.url,
    headers: savedPairs(server.headers),
  };
}

/** Splits a command line into arguments: whitespace separates, quotes group. */
export function parseArgs(text: string): string[] {
  const args: string[] = [];
  let current = "";
  let started = false;
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quote) {
      if (char === quote) quote = null;
      else if (char === "\\" && quote === '"' && /["\\]/.test(text[index + 1] ?? "")) current += text[++index];
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (char === "\\" && index + 1 < text.length) {
      current += text[++index];
      started = true;
    } else if (/\s/.test(char)) {
      if (started) args.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (started) args.push(current);
  return args;
}

/** One argument as `parseArgs` would read it back. */
function quoteArg(arg: string): string {
  if (arg !== "" && !/[\s"'\\]/.test(arg)) return arg;
  return `"${arg.replace(/["\\]/g, "\\$&")}"`;
}

export function formatArgs(args: readonly string[]): string {
  return args.map(quoteArg).join(" ");
}

/** Rows with a name; an empty row is an unfinished one, not an error. */
function filledPairs(pairs: readonly McpFormPair[]): NameValue[] {
  return pairs
    .filter((pair) => pair.name.trim() !== "")
    .map((pair) => ({ name: pair.name.trim(), value: pair.value }));
}

export function inputFromForm(form: McpServerForm): McpServerInput {
  const name = form.name.trim();
  if (form.transport === "stdio") {
    return {
      name,
      transport: "stdio",
      command: form.command.trim(),
      args: parseArgs(form.args),
      env: filledPairs(form.env),
    };
  }
  return { name, transport: form.transport, url: form.url.trim(), headers: filledPairs(form.headers) };
}

function duplicateName(pairs: readonly McpFormPair[]): string | null {
  const seen = new Set<string>();
  for (const { name } of filledPairs(pairs)) {
    if (seen.has(name)) return name;
    seen.add(name);
  }
  return null;
}

/** What is wrong with the form, in words for the dialog; null when it can be saved. */
export function validateMcpForm(form: McpServerForm, takenNames: readonly string[]): string | null {
  const name = form.name.trim();
  if (name === "") return "Give the server a name.";
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return "A name may use letters, digits, - and _ only.";
  if (name === RESERVED_MCP_SERVER_NAME) return `"${RESERVED_MCP_SERVER_NAME}" is oren's own server.`;
  if (takenNames.includes(name)) return `There is already a server called "${name}".`;
  if (form.transport === "stdio") {
    if (form.command.trim() === "") return "Say which command starts the server.";
    const env = duplicateName(form.env);
    return env ? `${env} is set twice.` : null;
  }
  if (!/^https?:\/\/\S+$/.test(form.url.trim())) return "The URL must start with http:// or https://.";
  const header = duplicateName(form.headers);
  return header ? `The ${header} header is set twice.` : null;
}
