/** Lays out XML or HTML one tag to a line. For reading only: it is never sent. */
const PIECE = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g;
const VOID = /^<(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b/i;
const INDENT = "  ";

export function formatXml(text: string): string {
  const lines: string[] = [];
  let depth = 0;
  for (const piece of text.match(PIECE) ?? []) {
    const trimmed = piece.trim();
    if (trimmed === "") continue;
    if (trimmed.startsWith("</")) {
      depth = Math.max(0, depth - 1);
      const last = lines.at(-1);
      // `<a>text</a>` and `<a></a>` stay on one line.
      const name = trimmed.slice(2).replace(/\s*>$/, "");
      if (last && new RegExp(`^\\s*<${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s[^>]*)?>[^<]*$`).test(last)) lines[lines.length - 1] = last + trimmed;
      else lines.push(INDENT.repeat(depth) + trimmed);
      continue;
    }
    const isTag = trimmed.startsWith("<");
    const last = lines.at(-1);
    if (!isTag && last?.endsWith(">") && !VOID.test(last.trimStart()) && /<[^/!?][^>]*[^/]>$|<[^/!?]>$/.test(last) && !trimmed.includes("\n")) {
      lines[lines.length - 1] = last + trimmed;
      continue;
    }
    lines.push(INDENT.repeat(depth) + trimmed);
    if (isTag && !/^<[!?]/.test(trimmed) && !trimmed.endsWith("/>") && !VOID.test(trimmed)) depth += 1;
  }
  return lines.join("\n");
}
