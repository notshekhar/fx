/** A one-line summary for a tool row; the full input goes in the payload. */
export function toolSummary(name: string, input: unknown): string {
  const record = input as Record<string, unknown> | undefined;
  const candidate =
    record?.["command"] ?? record?.["file_path"] ?? record?.["path"] ?? record?.["pattern"];
  if (typeof candidate === "string" && candidate.trim() !== "") {
    const flat = candidate.replace(/\s+/g, " ").trim();
    return `${name} ${flat.length > 90 ? `${flat.slice(0, 89)}…` : flat}`;
  }
  return name || "tool";
}

function detailOf(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return undefined;
  }
}

/**
 * Tool output as the terminal treats it: text, not a JSON dump.
 *
 * MEASURED against a live transcript: a persisted result is the AI SDK's
 * `{type, value}` envelope — `{"type":"text","value":"3\n"}` — so stringifying
 * it renders that literal JSON where the file lines, the unified diff or the
 * command's stdout should be. The unwrapping mirrors `stringifyResult` in
 * packages/cli/src/interactive/components/chat-history.ts, which is how the
 * terminal has always read these.
 */
export function toolOutputText(output: unknown): string | undefined {
  if (output === undefined || output === null) return undefined;
  if (typeof output === "string") return output;
  const record = output as Record<string, unknown>;

  if (typeof record.type === "string" && "value" in record) {
    const value = record.value;
    if (record.type === "text" || record.type === "error-text") {
      return typeof value === "string" ? value : String(value ?? "");
    }
    if (record.type === "json" || record.type === "error-json") {
      return detailOf(value);
    }
    if (record.type === "content" && Array.isArray(value)) {
      return value
        .map((part) => ((part as { type?: string })?.type === "text" ? (part as { text?: string }).text : ""))
        .filter(Boolean)
        .join("\n");
    }
  }

  // Code Mode's live result (core tools/code-mode): the text the model read.
  if (typeof record.text === "string" && typeof record.callCount === "number") return record.text;

  // The live stream carries the tool's own `{content: [{type,text}], isError}`
  // instead — the shape the TUI's ToolResultLike reads.
  const content = Array.isArray(record.content) ? record.content : null;
  if (content) {
    const text = content
      .filter(
        (part): part is { type: string; text: string } =>
          typeof part === "object" &&
          part !== null &&
          (part as { type?: unknown }).type === "text" &&
          typeof (part as { text?: unknown }).text === "string",
      )
      .map((part) => part.text)
      .join("\n")
      .trimEnd();
    if (text !== "") return text;
  }
  return detailOf(output);
}

export function argsOf(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}
