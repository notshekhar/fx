/**
 * `$skill` in a prompt, made into what Claude Code runs.
 *
 * The composer writes `$name` for every agent. Codex reads that itself;
 * Claude treats it as prose. Claude's only way to start a skill from the
 * prompt is a last text block that begins with `/name` — the text after the
 * name arrives as its arguments, and only one skill starts per message (from
 * t3code's ClaudeSkillDispatch.ts, which checked it against the CLI). So the
 * last mention becomes that block, earlier ones become `/name` inline for the
 * model to start with its Skill tool, and a `$HOME` that names no skill stays
 * as written.
 */
import type { ContentBlock } from "@agentclientprotocol/sdk";

/** The composer's skill token (t3code's `composerInlineTokens.ts`): any currency sign, then a name with a letter in it. */
const MENTION =
  /(^|\s)\p{Sc}(?![0-9][0-9_]*(?:[kKmMbBtT]|[eE][0-9]+)?(?:\s|$))(?=[a-zA-Z0-9:_-]*[a-zA-Z])([a-zA-Z0-9][a-zA-Z0-9:_-]*)(?=\s|$)/gu;

interface Mention {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

function mentionsIn(text: string, skills: ReadonlySet<string>): Mention[] {
  return [...text.matchAll(MENTION)].flatMap((match) => {
    const name = match[2] ?? "";
    if (!skills.has(name)) return [];
    const start = (match.index ?? 0) + (match[1]?.length ?? 0);
    return [{ name, start, end: (match.index ?? 0) + match[0].length }];
  });
}

/** `text` with each mention written `/name`. */
function inline(text: string, mentions: readonly Mention[]): string {
  return mentions.reduceRight((out, mention) => `${out.slice(0, mention.start)}/${mention.name}${out.slice(mention.end)}`, text);
}

export function dispatchClaudeSkills(blocks: readonly ContentBlock[], skills: ReadonlySet<string>): ContentBlock[] {
  if (skills.size === 0) return [...blocks];
  const lastText = blocks.findLastIndex((block) => block.type === "text");
  return blocks.flatMap((block, index): ContentBlock[] => {
    if (block.type !== "text") return [block];
    const mentions = mentionsIn(block.text, skills);
    if (mentions.length === 0) return [block];
    if (index !== lastText) return [{ ...block, text: inline(block.text, mentions) }];
    const last = mentions.at(-1)!;
    const leading = inline(block.text.slice(0, last.start), mentions.slice(0, -1)).trimEnd();
    const command = `/${last.name}${block.text.slice(last.end)}`.trimEnd();
    return [...(leading ? [{ ...block, text: leading }] : []), { ...block, text: command }];
  });
}
