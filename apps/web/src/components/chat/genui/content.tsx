/**
 * Text and Markdown. A Text given `size` ≥ 3 whose content is a figure draws
 * as a big headline number — the stat tile the guide's design recipes ask
 * for (packages/genui/src/prompt.ts).
 */
import type { ComponentRenderProps } from "@json-render/react";
import { use, type CSSProperties, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "~/lib/utils";

import { GenUiLinkContext } from "./genuiContext";
import { asText, cssColor, toneText } from "./look";

type Props = ComponentRenderProps<Record<string, unknown>>;

/** Rows a Text must be given before its figure is drawn big. */
const BIG_FIGURE_ROWS = 3;

/** Whether `text` is worth drawing big: it has digits and is short enough to be a figure. */
function isBigFigure(text: string): boolean {
  return /\d/.test(text) && text.length <= 16 && !text.includes("\n");
}

/** A link inside a UI; a click goes where the chat's own links go (GenUiLinkContext). */
function UiLink(props: { href: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const followLink = use(GenUiLinkContext);
  return (
    <a
      data-ui-fixed=""
      href={props.href}
      target="_blank"
      rel="noreferrer"
      className={props.className}
      style={props.style}
      onClick={(event) => followLink?.(event, props.href)}
    >
      {props.children}
    </a>
  );
}

/** `text` with every case-insensitive match of `query` marked. */
function highlighted(text: string, query: string): ReactNode {
  if (!query) return text;
  const lower = text.toLowerCase();
  const needle = query.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, from)) {
    parts.push(text.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-sm bg-warning/25 text-foreground">
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    from = at + needle.length;
  }
  parts.push(text.slice(from));
  return parts;
}

export function Text({ element }: Props) {
  const p = element.props;
  const content = asText(p.content);
  const big = typeof p.size === "number" && p.size >= BIG_FIGURE_ROWS && isBigFigure(content);
  const style: CSSProperties = { color: cssColor(p.fg), backgroundColor: cssColor(p.bg) };
  const className = cn(
    "min-w-0",
    toneText(p.tone),
    big ? "text-3xl leading-none font-semibold tracking-tight tabular-nums" : "text-sm leading-relaxed",
    p.wrap === false ? "truncate whitespace-pre" : "whitespace-pre-wrap break-words",
    p.bold === true && "font-semibold",
    p.dim === true && "opacity-60",
    p.italic === true && "italic",
    p.underline === true && "underline underline-offset-2",
    p.strikethrough === true && "line-through",
  );
  const body = highlighted(content, asText(p.highlightQuery));
  const link = asText(p.link);
  if (link) {
    return (
      <UiLink href={link} className={cn(className, "hover:underline")} style={style}>
        {body}
      </UiLink>
    );
  }
  return (
    <div data-ui-fixed="" className={className} style={style}>
      {body}
    </div>
  );
}

const REMARK_PLUGINS = [remarkGfm];
const MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children }) => (href ? <UiLink href={href}>{children}</UiLink> : children),
};

/**
 * Markdown inside a UI. Plain react-markdown rather than the chat's own
 * renderer: the chat's renderer draws ```spec fences as UI, so using it here
 * would be an import cycle and could nest a UI inside a UI.
 */
export function UiMarkdown({ text }: { text: string }) {
  return (
    <div className="chat-markdown min-w-0 text-sm leading-relaxed text-foreground/85">
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>{text}</ReactMarkdown>
    </div>
  );
}

export function Markdown({ element }: Props) {
  return <UiMarkdown text={asText(element.props.content)} />;
}
