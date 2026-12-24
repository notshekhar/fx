/** Bytes as text, in the encodings servers really send. */
import { describe, expect, test } from "bun:test";

import { EventStreamParser } from "./eventStream.js";
import { shownBytes } from "./messages.js";
import { fromWire, textOfBody, toWire } from "./textEncoding.js";

const bytes = (...values: number[]) => Buffer.from(values);

describe("a body as text", () => {
  test("is read in the encoding it is marked with, over what its type says", () => {
    expect(textOfBody(Buffer.from('\uFEFF{"a":"é"}'), "application/json")).toBe('{"a":"é"}');
    expect(textOfBody(Buffer.from("\uFEFFनमस्ते", "utf16le"), "text/plain; charset=utf-8")).toBe("नमस्ते");
    expect(textOfBody(Buffer.from("\uFEFFhé", "utf16le").swap16(), "")).toBe("hé");
  });

  test("else in the one its type names, or it names itself", () => {
    expect(textOfBody(bytes(0x93, 0xfa, 0x96, 0x7b), 'text/plain; charset="Shift_JIS"')).toBe("日本");
    expect(textOfBody(Buffer.concat([Buffer.from('<meta charset="shift_jis">'), bytes(0x93, 0xfa)]), "text/html")).toBe('<meta charset="shift_jis">日');
    expect(textOfBody(Buffer.concat([Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?>'), bytes(0xe9)]), "application/xml")).toEndWith("é");
  });

  test("an encoding nobody knows doesn't hide text", () => {
    expect(textOfBody(Buffer.from("né"), "text/plain; charset=utf8mb4")).toBe("né");
    expect(textOfBody(bytes(0x63, 0x61, 0x66, 0xe9), "text/plain")).toBe("café");
    expect(textOfBody(bytes(0x89, 0, 0xff), "")).toBeNull();
  });
});

test("a header keeps its characters on the way out and back", () => {
  expect([...toWire("é日")].every((char) => char.charCodeAt(0) < 256)).toBe(true);
  expect(fromWire(toWire("é日"))).toBe("é日");
  expect(fromWire("caf\xe9")).toBe("café");
});

describe("a socket's message", () => {
  test("stays text when it holds U+FFFD, or is cut in the middle of a character", () => {
    expect(shownBytes(Buffer.from("a\uFFFD"))).toEqual({ text: "a\uFFFD", binary: false });
    expect(shownBytes(Buffer.from("aé"), 2)).toEqual({ text: "a", binary: false });
  });

  test("is hex when it isn't text, also when only its end isn't", () => {
    expect(shownBytes(bytes(0x61, 0xc3))).toEqual({ text: "61 c3", binary: true });
  });
});

test("an event stream's byte order mark isn't part of its first field, and a character may arrive in halves", () => {
  const parser = new EventStreamParser();
  const stream = Buffer.from("\uFEFFdata: é\n\n");
  const events = [...stream].flatMap((byte) => parser.feed(Buffer.from([byte])));
  expect(events.map(({ data }) => data)).toEqual(["é"]);
});
