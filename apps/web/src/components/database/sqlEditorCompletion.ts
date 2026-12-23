/** Suggestions (database/sqlCompletion.ts) in the editor's completion list. */
import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";

import type { DatabaseSchema } from "~/database/api";
import { suggestSql, type Suggestion, type SuggestionKind } from "~/database/sqlCompletion";
import type { DatabaseType } from "~/loop/databases";

/** What the completion reads when it is asked, so a loaded schema needs no new editor. */
export interface SqlSource {
  readonly type: DatabaseType;
  readonly schema: DatabaseSchema | null;
}

const KIND_SIGNS: Readonly<Record<SuggestionKind, string>> = {
  column: "c",
  key: "k",
  table: "T",
  view: "V",
  schema: "S",
  alias: "a",
  join: "=",
  keyword: "",
  function: "ƒ",
};

/** Suggestions keep the order they came in: columns as the table has them, not by name. */
interface OrderedCompletion extends Completion {
  readonly order: number;
}

function completionOf(suggestion: Suggestion, order: number): OrderedCompletion {
  const { label, insert, kind, detail, rank } = suggestion;
  return { label, type: kind, boost: rank, order, ...(insert ? { apply: insert } : {}), ...(detail ? { detail } : {}) };
}

function kindBadge(completion: Completion): Node {
  const badge = document.createElement("span");
  badge.className = `cm-suggestionKind cm-suggestionKind-${completion.type}`;
  badge.textContent = KIND_SIGNS[completion.type as SuggestionKind] ?? "";
  return badge;
}

export function sqlCompletion(source: () => SqlSource) {
  const complete = (context: CompletionContext): CompletionResult | null => {
    const found = suggestSql({ sql: context.state.doc.toString(), caret: context.pos, ...source() });
    if (!found || (found.from === context.pos && !found.eager && !context.explicit)) return null;
    // Inside "quotes" only the bare name fits.
    const quoted = /["`]/.test(context.state.sliceDoc(found.from - 1, found.from));
    const options = found.suggestions.map((suggestion, order) =>
      completionOf(quoted ? { ...suggestion, insert: suggestion.label } : suggestion, order),
    );
    return { from: found.from, options, validFor: /^[\p{L}\p{N}_$]*$/u };
  };
  return autocompletion({
    override: [complete],
    icons: false,
    addToOptions: [{ render: kindBadge, position: 20 }],
    compareCompletions: (a, b) => (a as OrderedCompletion).order - (b as OrderedCompletion).order,
    activateOnTypingDelay: 60,
  });
}
