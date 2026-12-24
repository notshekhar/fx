/**
 * Saved responses (`examples:`). What only the mock server needs is kept under
 * `mock:`, so other tools that read the file pass over it.
 */
import type { Example, MockRule, RuleSource } from "@oren/api-client";
import { YAMLMap } from "yaml";

import { at, bare, block, isTrue, itemsOf, list, mapOr, put, string, textOf, type YamlNode } from "./yaml.js";
import { readRows, writeRows } from "./yamlRows.js";

const DEFAULT_INTERVAL_MS = 1000;
const RULE_SOURCES: readonly RuleSource[] = ["query", "header", "param", "body"];

function numberOf(node: YamlNode, otherwise: number): number {
  const value = Number.parseInt(textOf(node) ?? "", 10);
  return Number.isNaN(value) ? otherwise : value;
}

export function readExample(node: YamlNode, origin: number): Example {
  const [response, mock] = [at(node, "response"), at(node, "mock")];
  return {
    name: textOf(at(node, "name")) ?? "Example",
    status: numberOf(at(response, "status"), 200),
    headers: readRows(at(response, "headers")),
    bodyType: textOf(at(response, "body", "type")) ?? "json",
    body: textOf(at(response, "body", "data")) ?? "",
    delayMs: numberOf(at(mock, "delay"), 0),
    isDefault: isTrue(at(mock, "default")),
    rules: itemsOf(at(mock, "when")).map(readRule),
    intervalMs: numberOf(at(mock, "interval"), DEFAULT_INTERVAL_MS),
    loop: isTrue(at(mock, "loop")),
    origin,
  };
}

function readRule(node: YamlNode): MockRule {
  return {
    source: RULE_SOURCES.find((source) => source === textOf(at(node, "in"))) ?? "query",
    name: textOf(at(node, "name")) ?? "",
    value: textOf(at(node, "value")) ?? "",
    enabled: !isTrue(at(node, "disabled")),
  };
}

export function writeExample(entry: YAMLMap, example: Example): void {
  put(entry, "name", string(example.name, at(entry, "name")));
  const response = mapOr(at(entry, "response"));
  // A reason phrase of the old status would be wrong beside a new one.
  if (textOf(at(response, "status")) !== String(example.status)) put(response, "statusText", undefined);
  put(response, "status", bare(example.status, at(response, "status")));
  put(response, "headers", writeRows(at(response, "headers"), example.headers));
  const body = mapOr(at(response, "body"));
  put(body, "type", string(example.bodyType, at(body, "type")));
  put(body, "data", example.body === "" ? undefined : block(example.body, at(body, "data")));
  put(response, "body", body);
  put(entry, "response", response);
  put(entry, "mock", writeMock(at(entry, "mock"), example));
}

function writeMock(old: YamlNode, { delayMs, isDefault, bodyType, intervalMs, loop, rules }: Example): YamlNode {
  const mock = mapOr(old);
  const stream = bodyType === "sse";
  put(mock, "delay", delayMs > 0 ? bare(delayMs, at(mock, "delay")) : undefined);
  put(mock, "default", isDefault ? bare(true, at(mock, "default")) : undefined);
  put(mock, "interval", stream && intervalMs !== DEFAULT_INTERVAL_MS ? bare(intervalMs, at(mock, "interval")) : undefined);
  put(mock, "loop", stream && loop ? bare(true, at(mock, "loop")) : undefined);
  const kept = rules.filter(({ name, source }) => name !== "" || source === "body").map((rule, origin) => ({ ...rule, origin }));
  put(mock, "when", list(at(mock, "when"), kept, writeRule));
  return mock.items.length === 0 ? undefined : mock;
}

function writeRule(entry: YAMLMap, { source, name, value, enabled }: MockRule): void {
  put(entry, "in", string(source, at(entry, "in")));
  put(entry, "name", string(name, at(entry, "name")));
  put(entry, "value", string(value, at(entry, "value")));
  put(entry, "disabled", enabled ? undefined : bare(true, at(entry, "disabled")));
}
