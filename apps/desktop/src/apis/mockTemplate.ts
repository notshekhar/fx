/** Fills in a mock answer from the call it answers: `{{request.params.id}}`, `{{message.name}}`, `{{$randomEmail}}`, or any variable. */
import { VARIABLE } from "@oren/api-client";

import { fakeValue } from "./fakeValues.js";
import { headerOf } from "./httpSend.js";
import { parsedJson } from "./messages.js";
import { lookupJson, type IncomingCall } from "./mockRoutes.js";

export interface TemplateContext {
  readonly call: IncomingCall;
  readonly params: Readonly<Record<string, string>>;
  /** The collection's variables. */
  readonly lookup: (name: string) => string | undefined;
  /** A socket's incoming message. */
  readonly message?: string;
}

function fromCall(name: string, { call, params }: TemplateContext): string | undefined {
  const [part = "", ...rest] = name.replace(/^request\./, "").split(".");
  const key = rest.join(".");
  if (part === "body") return key === "" ? call.body : lookupJson(key, parsedJson(call.body));
  if (key === "") return name === "request.method" ? call.method : name === "request.path" ? call.path : undefined;
  if (part === "params") return params[key];
  if (part === "query") return call.query.get(key) ?? undefined;
  return part === "headers" ? headerOf(call.headers, key.toLowerCase()) : undefined;
}

function valueOf(name: string, context: TemplateContext): string | undefined {
  const { message, lookup } = context;
  if (message !== undefined && name === "message") return message;
  if (message !== undefined && name.startsWith("message.")) return lookupJson(name.slice("message.".length), parsedJson(message));
  if (name.startsWith("$")) return fakeValue(name.slice(1));
  return fromCall(name, context) ?? lookup(name);
}

export function renderTemplate(text: string, context: TemplateContext): string {
  return text.replace(VARIABLE, (whole, name: string) => valueOf(name, context) ?? whole);
}
