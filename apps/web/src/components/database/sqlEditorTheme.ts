/** The SQL editor in oren's colours. They are the theme's own variables, so a theme change needs nothing here. */
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

const colours = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: "var(--chip-violet-foreground)" },
  { tag: [tags.string, tags.special(tags.string)], color: "var(--chip-green-foreground)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--chip-orange-foreground)" },
  { tag: [tags.typeName, tags.standard(tags.name)], color: "var(--chip-blue-foreground)" },
  { tag: [tags.lineComment, tags.blockComment], color: "var(--muted-foreground)", fontStyle: "italic", opacity: "0.8" },
]);

const mix = (colour: string, percent: number) => `color-mix(in srgb, ${colour} ${percent}%, transparent)`;

const editorTheme = EditorView.theme({
  "&": { height: "100%", fontSize: "12.5px", backgroundColor: "transparent", color: "var(--foreground)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.65", overscrollBehavior: "contain" },
  ".cm-content": { padding: "10px 0", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0 12px 0 10px" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)", borderLeftWidth: "1.5px" },
  ".cm-placeholder": { color: "var(--muted-foreground)", opacity: "0.7" },
  ".cm-gutters": { backgroundColor: "transparent", border: "none", color: mix("var(--muted-foreground)", 55) },
  ".cm-lineNumbers .cm-gutterElement": { minWidth: "34px", padding: "0 4px 0 10px" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--foreground)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: mix("var(--primary)", 24) },
  ".cm-selectionMatch": { backgroundColor: mix("var(--primary)", 12) },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: mix("var(--primary)", 22), outline: "none" },
  "&.cm-focused .cm-nonmatchingBracket": { backgroundColor: mix("var(--destructive)", 22) },
  // The statement ⌘↵ would run.
  ".cm-statement": { backgroundColor: mix("var(--primary)", 5), boxShadow: `inset 2px 0 0 ${mix("var(--primary)", 60)}` },
  ".cm-sqlError": { textDecoration: "underline wavy var(--destructive) 1px", textUnderlineOffset: "3px", backgroundColor: mix("var(--destructive)", 12) },
  ".cm-panels": { backgroundColor: "var(--card)", color: "var(--foreground)", borderColor: "var(--border)" },
  ".cm-panel.cm-search": { fontFamily: "var(--font-sans)", padding: "6px 8px" },
  ".cm-textfield": { backgroundColor: "transparent", border: "1px solid var(--border)", borderRadius: "6px", padding: "2px 6px" },
  ".cm-button": { backgroundImage: "none", backgroundColor: "var(--accent)", border: "none", borderRadius: "6px", padding: "2px 8px" },
  ".cm-searchMatch": { backgroundColor: mix("var(--warning)", 30) },
  ".cm-searchMatch-selected": { backgroundColor: mix("var(--warning)", 55) },
});

/** The completion list, drawn like oren's menus. */
const completionTheme = EditorView.theme({
  ".cm-tooltip": {
    border: "1px solid var(--border)",
    borderRadius: "8px",
    backgroundColor: "var(--popover)",
    color: "var(--popover-foreground)",
    boxShadow: "0 8px 24px rgb(0 0 0 / 0.18)",
    overflow: "hidden",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": { fontFamily: "var(--font-mono)", maxHeight: "240px", minWidth: "260px", maxWidth: "460px", padding: "4px" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { display: "flex", alignItems: "center", gap: "8px", padding: "3px 6px", borderRadius: "5px", fontSize: "12px", lineHeight: "18px" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--accent)", color: "var(--accent-foreground)" },
  ".cm-completionLabel": { flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  ".cm-completionMatchedText": { textDecoration: "none", color: "var(--primary)", fontWeight: "600" },
  ".cm-completionDetail": { margin: "0", fontStyle: "normal", fontSize: "11px", color: "var(--muted-foreground)", whiteSpace: "nowrap" },
  ".cm-suggestionKind": {
    display: "inline-flex",
    flexShrink: "0",
    alignItems: "center",
    justifyContent: "center",
    width: "16px",
    height: "16px",
    borderRadius: "4px",
    fontSize: "10px",
    fontWeight: "600",
    backgroundColor: "var(--chip-neutral)",
    color: "var(--chip-neutral-foreground)",
  },
  ".cm-suggestionKind-column": { backgroundColor: "var(--chip-blue)", color: "var(--chip-blue-foreground)" },
  ".cm-suggestionKind-key, .cm-suggestionKind-join": { backgroundColor: "var(--chip-orange)", color: "var(--chip-orange-foreground)" },
  ".cm-suggestionKind-table, .cm-suggestionKind-view": { backgroundColor: "var(--chip-green)", color: "var(--chip-green-foreground)" },
  ".cm-suggestionKind-function": { backgroundColor: "var(--chip-violet)", color: "var(--chip-violet-foreground)" },
});

export const sqlEditorTheme = [editorTheme, completionTheme, syntaxHighlighting(colours)];
