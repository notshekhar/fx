/** Colouring for what requests are written in. Small readers of one token at a time: nothing here needs a syntax tree. */
import { type StreamParser, StreamLanguage, type StringStream } from "@codemirror/language";

export type EditorLanguage = "json" | "javascript" | "graphql" | "xml" | "markdown" | "text";

const NUMBER = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const WORD = /^[A-Za-z_$][\w$]*/;

/** Reads to the closing quote, or the end of the line. */
function readString(stream: StringStream, quote: string): void {
  let escaped = false;
  while (!stream.eol()) {
    const next = stream.next();
    if (next === quote && !escaped) return;
    escaped = next === "\\" && !escaped;
  }
}

const json: StreamParser<unknown> = {
  name: "json",
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match("{{")) {
      stream.match(/^[^{}]*\}\}/);
      return "variableName";
    }
    if (stream.eat('"')) {
      readString(stream, '"');
      return stream.match(/^\s*:/, false) ? "propertyName" : "string";
    }
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match(NUMBER)) return "number";
    if (stream.match(/^(?:true|false)\b/)) return "bool";
    if (stream.match(/^null\b/)) return "null";
    stream.next();
    return null;
  },
};

/** Languages that read as words, strings and comments. */
function wordLanguage({ name, keywords, globals = "", comment, quotes }: { name: string; keywords: string; /** What is there without being declared. */ globals?: string; comment: string; quotes: readonly string[] }): StreamParser<{ until: string | null }> {
  const tones = new Map([...globals.split(" ").map((word) => [word, "variableName.standard"] as const), ...keywords.split(" ").map((word) => [word, "keyword"] as const)]);
  return {
    name,
    startState: () => ({ until: null }),
    token(stream, state) {
      if (state.until) {
        const tone = state.until === "*/" ? "comment" : "string";
        if (stream.skipTo(state.until)) {
          stream.match(state.until);
          state.until = null;
        } else {
          stream.skipToEnd();
        }
        return tone;
      }
      if (stream.eatSpace()) return null;
      if (stream.match(comment)) {
        stream.skipToEnd();
        return "comment";
      }
      for (const open of name === "javascript" ? ["/*", "`"] : ['"""']) {
        if (!stream.match(open)) continue;
        state.until = open === "/*" ? "*/" : open;
        return open === "/*" ? "comment" : "string";
      }
      const next = stream.peek()!;
      if (quotes.includes(next)) {
        stream.next();
        readString(stream, next);
        return "string";
      }
      if (stream.match(NUMBER)) return "number";
      const word = stream.match(WORD) as RegExpMatchArray | null;
      if (word) return tones.get(word[0]) ?? (stream.match(/^\s*[:(]/, false) ? "propertyName" : null);
      stream.next();
      return null;
    },
    languageData: { commentTokens: { line: comment }, closeBrackets: { brackets: ["(", "[", "{", ...quotes] } },
  };
}

const javascript = wordLanguage({
  name: "javascript",
  keywords:
    "async await break case catch class const continue default delete do else export false finally for function if import in instanceof let new null of return switch this throw true try typeof undefined var void while yield",
  globals: "oren request response test expect console ping bru req res",
  comment: "//",
  quotes: ['"', "'"],
});

const graphql = wordLanguage({
  name: "graphql",
  keywords: "query mutation subscription fragment on true false null type input enum interface union scalar directive schema extend",
  comment: "#",
  quotes: ['"'],
});

const xml: StreamParser<{ inTag: boolean; inComment: boolean }> = {
  name: "xml",
  startState: () => ({ inTag: false, inComment: false }),
  token(stream, state) {
    if (state.inComment || stream.match("<!--")) {
      state.inComment = !stream.skipTo("-->");
      if (state.inComment) stream.skipToEnd();
      else stream.match("-->");
      return "comment";
    }
    if (!state.inTag) {
      if (stream.match(/^<[/?!]?[\w:.-]*/)) {
        state.inTag = true;
        return "tagName";
      }
      if (!stream.skipTo("<")) stream.skipToEnd();
      return null;
    }
    if (stream.eatSpace()) return null;
    if (stream.match(/^[/?]?>/)) {
      state.inTag = false;
      return "tagName";
    }
    const next = stream.next()!;
    if (next === '"' || next === "'") {
      readString(stream, next);
      return "string";
    }
    stream.eatWhile(/[^\s=>"'/?]/);
    return "attributeName";
  },
};

/** Enough of Markdown to find one's way in notes: headings, code, quotes and links. */
const markdown: StreamParser<{ inFence: boolean }> = {
  name: "markdown",
  startState: () => ({ inFence: false }),
  token(stream, state) {
    if (stream.sol() && stream.match(/^\s*```.*/)) {
      state.inFence = !state.inFence;
      return "string";
    }
    if (state.inFence) {
      stream.skipToEnd();
      return "string";
    }
    if (stream.sol() && stream.match(/^#{1,6}\s.*/)) return "keyword";
    if (stream.sol() && stream.match(/^\s*(?:[-*+>]|\d+\.)\s/)) return "number";
    if (stream.match(/^`[^`]+`/)) return "string";
    if (stream.match(/^\*\*[^*]+\*\*/)) return "attributeName";
    if (stream.match(/^\[[^\]]*\]\([^)]*\)/) || stream.match(/^https?:\/\/[^\s)]+/)) return "propertyName";
    stream.next();
    // On to whatever may start something else.
    stream.eatWhile(/[^`*[h]/);
    return null;
  },
};

const LANGUAGES = {
  json: StreamLanguage.define(json),
  javascript: StreamLanguage.define(javascript),
  graphql: StreamLanguage.define(graphql),
  xml: StreamLanguage.define(xml),
  markdown: StreamLanguage.define(markdown),
} as const;

export const languageExtension = (language: EditorLanguage) => (language === "text" ? [] : LANGUAGES[language]);
