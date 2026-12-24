/** Text out of bytes, in whichever encoding they are, and header values as they go over the wire. */

const MARKS: ReadonlyArray<{ readonly bytes: readonly number[]; readonly encoding: string }> = [
  { bytes: [0xef, 0xbb, 0xbf], encoding: "utf-8" },
  { bytes: [0xff, 0xfe], encoding: "utf-16le" },
  { bytes: [0xfe, 0xff], encoding: "utf-16be" },
];
/** Where a page or an XML document says its own encoding, it does so near its start. */
const DECLARED_WITHIN = 1024;
const NOT_TEXT = /^(image|audio|video|font)\/(?!svg)|application\/(pdf|zip|octet-stream)/i;
const SAYS_TEXT = /^text\/|json|xml|javascript|x-www-form-urlencoded/i;
/** What browsers read text as that isn't UTF-8 and doesn't say what it is. */
const OLD_WEB = "windows-1252";

/**
 * The bytes in one encoding, or null when they aren't text in it. With `cut`
 * they are the start of something longer, so the last character may be half.
 */
export function strictText(bytes: Uint8Array, encoding: string, cut = false): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes, { stream: cut });
  } catch {
    return null;
  }
}

/** The encoding by its name, or null for one there is no reader for. */
function known(name: string | undefined): string | null {
  if (!name) return null;
  try {
    return new TextDecoder(name).encoding;
  } catch {
    return null;
  }
}

function markedEncoding(body: Buffer): string | null {
  return MARKS.find(({ bytes }) => bytes.every((byte, index) => body[index] === byte))?.encoding ?? null;
}

function declaredEncoding(body: Buffer): string | null {
  const start = body.toString("latin1", 0, DECLARED_WITHIN);
  const found = /^\s*<\?xml[^>]*\sencoding=["']([\w.:-]+)/i.exec(start) ?? /<meta[^>]*\scharset=["']?([\w.:-]+)/i.exec(start) ?? /<meta[^>]*charset=([\w.:-]+)/i.exec(start);
  const encoding = known(found?.[1]);
  // It was read as single bytes, so it can't be this, whatever it says.
  return encoding?.startsWith("utf-16") ? null : encoding;
}

/** A body as text, or null for bytes that aren't: what is marked in it counts most, then what its type says, then what it says itself. */
export function textOfBody(body: Buffer, contentType: string): string | null {
  if (body.length === 0) return "";
  if (NOT_TEXT.test(contentType)) return null;
  const named = known(/charset=["']?([\w.:-]+)/i.exec(contentType)?.[1]);
  const encoding = markedEncoding(body) ?? named ?? declaredEncoding(body);
  if (encoding) return new TextDecoder(encoding).decode(body);
  return strictText(body, "utf-8") ?? (SAYS_TEXT.test(contentType) ? new TextDecoder(OLD_WEB).decode(body) : null);
}

/** Node writes a header one byte per character; this makes those the bytes of its UTF-8. */
export function toWire(value: string): string {
  return Buffer.from(value, "utf8").toString("latin1");
}

/** A header Node read one character per byte, as the UTF-8 it may be. */
export function fromWire(value: string): string {
  return strictText(Buffer.from(value, "latin1"), "utf-8") ?? value;
}
