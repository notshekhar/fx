/** What the SQL editor draws beyond oren's own editor theme. */
import { EditorView } from "@codemirror/view";

import { editorTheme, mix } from "../workbench/editorTheme";

const sqlMarks = EditorView.theme({
  // The statement ⌘↵ would run.
  ".cm-statement": { backgroundColor: mix("var(--primary)", 5), boxShadow: `inset 2px 0 0 ${mix("var(--primary)", 60)}` },
  ".cm-sqlError": { textDecoration: "underline wavy var(--destructive) 1px", textUnderlineOffset: "3px", backgroundColor: mix("var(--destructive)", 12) },
  ".cm-suggestionKind-column": { backgroundColor: "var(--chip-blue)", color: "var(--chip-blue-foreground)" },
  ".cm-suggestionKind-key, .cm-suggestionKind-join": { backgroundColor: "var(--chip-orange)", color: "var(--chip-orange-foreground)" },
  ".cm-suggestionKind-table, .cm-suggestionKind-view": { backgroundColor: "var(--chip-green)", color: "var(--chip-green-foreground)" },
  ".cm-suggestionKind-function": { backgroundColor: "var(--chip-violet)", color: "var(--chip-violet-foreground)" },
});

export const sqlEditorTheme = [editorTheme, sqlMarks];
