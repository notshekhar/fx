/** Server-sent events out of a response's bytes, as they arrive. */
import { StringDecoder } from "node:string_decoder";

import type { StreamEvent } from "@oren/api-client";

export class EventStreamParser {
  readonly #decoder = new StringDecoder("utf8");
  readonly #opened = performance.now();
  #rest = "";
  #started = false;
  #count = 0;
  #event = "";
  #data: string[] = [];
  #id: string | null = null;

  feed(chunk: Buffer): StreamEvent[] {
    const text = this.#rest + this.#withoutMark(this.#decoder.write(chunk));
    // A `\r` at the end may be half of a `\r\n`.
    const lines = text.split(/\r\n|\n|\r(?!$)/);
    this.#rest = lines.pop()!;
    return lines.flatMap((line) => this.#line(line));
  }

  /** A stream may begin with a byte order mark, which isn't part of its first field. */
  #withoutMark(text: string): string {
    if (this.#started || text === "") return text;
    this.#started = true;
    return text.replace(/^\uFEFF/, "");
  }

  /** What was left when the stream ended without a last blank line. */
  finish(): StreamEvent[] {
    const rest = this.#rest.replace(/\r$/, "");
    this.#rest = "";
    return [...(rest === "" ? [] : this.#line(rest)), ...this.#line("")];
  }

  #line(line: string): StreamEvent[] {
    if (line === "") return this.#dispatch();
    const [, field = "", value = ""] = /^([^:]*)(?:: ?(.*))?$/s.exec(line) ?? [];
    if (field === "event") this.#event = value;
    else if (field === "data") this.#data.push(value);
    else if (field === "id") this.#id = value;
    return [];
  }

  #dispatch(): StreamEvent[] {
    if (this.#data.length === 0 && this.#event === "") return [];
    this.#count += 1;
    const event: StreamEvent = {
      index: this.#count,
      offsetMs: Math.round(performance.now() - this.#opened),
      event: this.#event || "message",
      data: this.#data.join("\n"),
      id: this.#id,
    };
    this.#event = "";
    this.#data = [];
    return [event];
  }
}
