/**
 * The guide an agent reads before drawing UI in oren (the MCP tool `ui_guide`).
 *
 * The format and the component reference are json-render's own inline chat
 * prompt, generated from the catalog, so props and expression syntax can never
 * drift from what the renderer accepts. oren's part — when to draw, how oren lays
 * a spec out, what looks good, and motion — follows it. The recipes are loop's
 * (packages/core/src/tools/ui/prompt.ts), restated for a UI written as
 * ```spec lines in the reply instead of passed as a tool argument.
 */
import { uiCatalog } from "./catalog";
import { UI_FENCE_LANGUAGE } from "./components";
import { formatUiSubmission, UI_SUBMIT_ACTION } from "./submission";

const SYSTEM = `oren draws live UI inside your reply while you write it — charts, tables, stat tiles, meters, tabs, lists, forms — from json-render patch lines in a \`\`\`${UI_FENCE_LANGUAGE} block.`;

/**
 * json-render's generic prompt asks for invented sample data, which is right
 * for a demo and wrong for an agent: every value shown must be real. That
 * line is left out, and a rule below says so.
 */
const SAMPLE_DATA_LINE = /^Include realistic sample data/;

const RULES = [
    "Every number and every row must be real — get it with your tools first. Never invent data to fill a UI.",
    `One \`\`\`${UI_FENCE_LANGUAGE} block per UI, each a complete spec of its own; you may write prose before and after it.`,
    // Measured 2026-12-18: Claude drafted a dashboard in its thinking, then
    // told the person it was "drawn above" — nothing had been drawn.
    `Write the \`\`\`${UI_FENCE_LANGUAGE} block in your visible reply. Only the reply is drawn: a spec written in your thinking never reaches the screen.`,
];

const WHEN = `WHEN TO DRAW:
Any time you would show something visual, draw it instead of writing ASCII art, box characters or a wide markdown table: numbers over time or side by side (Chart, Sparkline), progress or proportions (Meter), data with columns (Table), a status board, a comparison of options, a picture of shapes (Canvas). Also when the answer reads better as UI than prose: a form collecting several values at once, a list to pick from or tick through, results split across Tabs. NOT for plain answers — just write text.`;

const SUBMIT_EXAMPLE = formatUiSubmission("Deploy", { result: "iad1", state: { region: "iad1" } });

const BEHAVIOUR = `HOW IT BEHAVES:
Nothing waits on the UI. It stays in the thread, so finish your reply normally; never ask the person to reply to it, and never stop to wait. They use it with the mouse whenever they like: clicking a Tab switches it, a Listbox/Table row picks it, a CheckboxGroup row ticks it, a Button presses it, an Input/Textarea takes typing. setState / pushState / removeState and $bindState all run locally with no call back to you, so a UI can be a small app (filters, tabs, a todo list) on its own.
There is nothing to close: NEVER add Close, Cancel, Dismiss or Done-without-data buttons. Add a submit Button only when you need the person's input back — "on": { "press": { "action": "${UI_SUBMIT_ACTION}", "params": { "result": { "$state": "/form" } } } }. Its press reaches you as their next message, labelled with the root Stack's "title" (or "UI"):
${SUBMIT_EXAMPLE}
They can submit more than once.`;

const STREAMING = `HOW IT STREAMS:
oren applies each line the moment you finish it, so write in reading order: /root, then the outer Stack, then each section top-down, with the /state a section reads right after its elements. A child listed before its element exists is simply left out until the element arrives. Never put patch lines outside the fence, and never wrap them in another code block.`;

const LAYOUT = `HOW OREN DRAWS IT (so you never need to look this up):
- The reply column is about 700px wide (~90 characters) and the UI grows downward with its content. Keep it compact: well under 60 elements.
- "gap" and "padding" count half-line steps: 1 is a small gap, 2-3 separates sections.
- A vertical Stack draws its children one after another. A horizontal Stack gives Text and Button their natural width and splits the rest evenly between the other children.
- A titled Stack always gets a border. Tones map to oren's theme: primary = accent, success = green, destructive = red, highlight = amber, muted = grey.
- Tabs show ONE child: the one whose id equals the active item's value, else the child at the same position as the active item.
- Table rows are clickable only when the Table has an "on" binding or a bound "value". A status cell that starts with ● ◐ ○ ✕ gets that status's colour.
- Meter "value" is a 0..1 fraction (a number above 1 is read as a percent); it draws as "label  ▬▬▬▬▬▬▬───  72%", so a column of Meters reads as a bar chart.
- "size" on a Text whose content is a figure ("1,556", "98.4%", "310 ms") and size >= 3 draws it as a big headline number.
- "size" on a Sparkline or Chart is its height in lines: a Sparkline of size 2-3 is a small filled area (great under a big figure); a Chart is 8 lines unless "size". A Chart with ONE series draws a filled area; with several, lines — give each series a tone.
- Canvas coordinates are in dots: braille mode packs 2x4 dots per line-cell, blocks mode 1x2. rect and circle draw OUTLINES — fill a bar with several lines.
- A Dialog cannot float over the chat: when open it draws in place, under its parent's content.`;

const DESIGN = `DESIGN — make it look like a polished dashboard, not a form dump:
- Header first: a horizontal Stack of [Text bold title, Text status badge like "● DEGRADED" in a tone, optional Button for the one obvious action].
- Stat tiles for headline numbers: a horizontal Stack (gap 3) of 2-4 vertical Stacks, each [Text muted label, Text figure with size 3 and a tone, Sparkline size 2 in the same tone]. The tone says good (success), watch (highlight), bad (destructive), neutral (primary).
- Breakdowns and comparisons: a vertical Stack of Meters with short labels — the worst one destructive or highlight, the rest primary. Durations or timelines the same way, one Meter per step.
- Trends: a one-series Chart, size 6-8, under a bold Text section title.
- Records: a Table with a status glyph first in the status column — "● Ready", "◐ Building", "○ Queued", "✕ Failed".
- Separate sections with gap and a bold Text title, not borders; use at most one bordered Stack, around the whole thing if at all.
- Put two sections side by side with a horizontal Stack when each is narrow (a chart beside a column of Meters).`;

const ANIMATION = `ANIMATION — a spec can move. Add an "animate" block as the LAST line of the fence; it plays once the block is complete, writing values into state over time, and elements read them with $state / $template / $cond like any other state:
{"op":"add","path":"/animate","value":{"fps":15,"tweens":[{"path":"/load","from":0,"to":0.72,"ms":1200,"ease":"out"}],"cycles":[{"path":"/spin","values":["◐","◓","◑","◒"],"ms":120}]}}
- A tween moves a number from "from" to "to" over "ms" (also an array of numbers, element by element — a Chart's or Sparkline's data growing in). ease: linear | in | out | inOut (default). repeat: once (default) | loop | bounce. Optional "delay" (ms) staggers tracks; "round" sets decimal places (default 3, 0 for whole numbers).
- A cycle steps through "values" (any JSON: glyphs, labels, whole arrays as keyframes), "ms" per value; repeat: loop (default) | once.
- Seed every animated path in /state with its first value. Read it with { "$state": "/load" } or inside text with { "$template": "Loading \${/load}" }.
- When a Chart's or Sparkline's data animates, set its "min" and "max" to the final range — otherwise the axis rescales every frame and the growth cannot be seen.
- Use motion to explain or to show something live: a meter filling to its real value, a bar chart growing in, a pulse on a status. Values still must be real.`;

let cached: string | undefined;

/** json-render's inline prompt for the catalog, minus its call for invented data. */
function catalogPrompt(): string {
    return uiCatalog
        .prompt({ mode: "inline", system: SYSTEM, customRules: RULES })
        .split("\n")
        .filter((line) => !SAMPLE_DATA_LINE.test(line))
        .join("\n");
}

/** The whole guide. Built once — the catalog does not change at runtime. */
export function uiPrompt(): string {
    cached ??= [catalogPrompt(), WHEN, BEHAVIOUR, STREAMING, LAYOUT, DESIGN, ANIMATION].join("\n\n");
    return cached;
}
