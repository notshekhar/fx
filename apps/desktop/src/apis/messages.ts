/** Socket messages as bytes, and as text to show. */
import { strictText } from "./textEncoding.js";

/** The bytes a `hex` message stands for. */
export function hexBytes(text: string): Buffer {
  const digits = text.replace(/0x|[\s:,-]/gi, "");
  if (digits.length % 2 !== 0 || /[^0-9a-f]/i.test(digits)) throw new Error("That isn't hex: use pairs like 48 65 6c 6c 6f.");
  return Buffer.from(digits, "hex");
}

export function payloadOf(type: string, text: string): Buffer | string {
  return type === "hex" ? hexBytes(text) : text;
}

export function hexText(bytes: Buffer): string {
  return bytes.toString("hex").replace(/..(?!$)/g, "$& ");
}

/** The bytes as text, or as hex when they aren't text; at most `limit` of them. */
export function shownBytes(bytes: Buffer, limit = Infinity): { readonly text: string; readonly binary: boolean } {
  const shown = bytes.subarray(0, limit);
  const text = strictText(shown, "utf-8", shown.length < bytes.length);
  // oxlint-disable-next-line no-control-regex -- control characters are what tells bytes from text
  const binary = text === null || /[\0-\x08]/.test(text);
  return { text: binary ? hexText(shown) : text, binary };
}

export function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
