/** A URL in colour: its `:path` params, red without a value, and the names and values of its query. */
import type { Extension } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

import { type UrlPart, type UrlPartKind, urlParts } from "~/api/urlParts";

import { mix } from "../../workbench/editorTheme";
import { hintsOnHover, MISSING_CLASS } from "./hints";

/** Why params have no value, by their name. */
type ParamProblems = ReadonlyMap<string, string>;

const MARKS: Readonly<Record<UrlPartKind, Decoration>> = {
  mark: Decoration.mark({ class: "cm-urlMark" }),
  "path-param": Decoration.mark({ class: "cm-urlParam" }),
  "query-name": Decoration.mark({ class: "cm-urlName" }),
  "query-value": Decoration.mark({ class: "cm-urlValue" }),
};
const MISSING = Decoration.mark({ class: MISSING_CLASS });

function problemOf({ kind, from, to }: UrlPart, url: string, problems: ParamProblems): string | undefined {
  return kind === "path-param" ? problems.get(url.slice(from + 1, to)) : undefined;
}

function marksIn({ state }: EditorView, problems: ParamProblems): DecorationSet {
  const url = state.doc.toString();
  return Decoration.set(urlParts(url).map((part) => (problemOf(part, url, problems) ? MISSING : MARKS[part.kind]).range(part.from, part.to)));
}

const marks = (problems: ParamProblems) =>
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = marksIn(view, problems);
      }
      update({ docChanged, view }: ViewUpdate) {
        if (docChanged) this.decorations = marksIn(view, problems);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );

const hints = (problems: ParamProblems) =>
  hintsOnHover(({ state }, position) => {
    const url = state.doc.toString();
    const part = urlParts(url).find(({ kind, from, to }) => kind === "path-param" && from <= position && position <= to);
    const problem = part && problemOf(part, url, problems);
    return problem ? { from: part.from, to: part.to, title: problem, detail: "Set it under Params" } : null;
  });

const look = EditorView.theme({
  ".cm-urlMark": { color: "var(--muted-foreground)" },
  ".cm-urlParam": { borderRadius: "3px", color: "var(--chip-orange-foreground)", backgroundColor: mix("var(--chip-orange-foreground)", 12) },
  ".cm-urlName": { color: "var(--chip-blue-foreground)" },
  ".cm-urlValue": { color: "var(--chip-green-foreground)" },
});

export const urlMarks = (problems: ParamProblems): Extension => [marks(problems), hints(problems), look];
