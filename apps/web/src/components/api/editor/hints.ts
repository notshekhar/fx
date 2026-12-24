/** What editors say about a part of their text: the look of something missing, and the card on hover. */
import { type Extension } from "@codemirror/state";
import { EditorView, hoverTooltip } from "@codemirror/view";

import { mix } from "../../workbench/editorTheme";

export interface Hint {
  readonly from: number;
  readonly to: number;
  readonly title: string;
  readonly detail: string;
}

export const MISSING_CLASS = "cm-missing";

function card({ title, detail }: Hint): HTMLElement {
  const root = document.createElement("div");
  root.className = "cm-hint";
  root.append(title);
  const source = document.createElement("div");
  source.className = "cm-hint-detail";
  source.textContent = detail;
  root.append(source);
  return root;
}

const look = EditorView.theme({
  // Underlined as well: colour alone is lost beside the other colours, and on some eyes.
  [`.${MISSING_CLASS}, .${MISSING_CLASS} *`]: { color: "var(--destructive)" },
  [`.${MISSING_CLASS}`]: {
    borderRadius: "3px",
    backgroundColor: mix("var(--destructive)", 22),
    textDecoration: "underline wavy var(--destructive) 1px",
    textUnderlineOffset: "3px",
  },
  ".cm-hint": { padding: "5px 9px", maxWidth: "340px", fontFamily: "var(--font-mono)", fontSize: "12px", wordBreak: "break-all" },
  ".cm-hint-detail": { fontFamily: "var(--font-sans)", fontSize: "11px", color: "var(--muted-foreground)", wordBreak: "normal" },
});

/** Shows the hint for the text under the pointer. */
export function hintsOnHover(hintAt: (view: EditorView, position: number) => Hint | null): Extension {
  const hover = hoverTooltip(
    (view, position) => {
      const hint = hintAt(view, position);
      return hint && { pos: hint.from, end: hint.to, above: false, create: () => ({ dom: card(hint) }) };
    },
    { hoverTime: 250 },
  );
  return [hover, look];
}
