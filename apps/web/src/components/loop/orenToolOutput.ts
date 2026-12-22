/**
 * Reading what oren's MCP tools answered. Each agent's adapter hands a tool's
 * text on its own way — as is, inside a ``` fence, or as the MCP content list
 * stringified — so the JSON is unwrapped before it is read.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A tool's JSON answer — bare, fenced, or inside an MCP `[{ type: "text", text }]` list. */
export function parsedToolOutput(output: string | undefined): unknown {
  if (!output) return null;
  const text = output.trim().replace(/^```[\w-]*\n([\s\S]*?)\n?```$/, "$1");
  try {
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return value;
    const first = value.find((item): item is { text: string } => isRecord(item) && typeof item.text === "string");
    return first ? JSON.parse(first.text) : value;
  } catch {
    return null;
  }
}
