import { use } from "react";
import type { Components } from "react-markdown";
import { renderSkillInlineMarkdownChildren } from "../chat/SkillInlineText";
import { StreamingBlockContext } from "./streamingBlock";
import type { MarkdownComponentInputs } from "./types";

function findTaskListMarkerOffset(markdown: string, listItemStart: number): number | null {
  const firstLineEnd = markdown.indexOf("\n", listItemStart);
  const firstLine = markdown.slice(
    listItemStart,
    firstLineEnd === -1 ? markdown.length : firstLineEnd,
  );
  const match = firstLine.match(/^(?:\s*(?:[-+*]|\d+[.)])\s+)(\[[ xX]\])/);
  if (!match?.[1]) return null;
  return listItemStart + firstLine.indexOf(match[1]);
}

/** List items, and their checkboxes when the text can be written back. */
export function taskListComponents({
  onTaskListChange,
  skills,
}: MarkdownComponentInputs): Pick<Components, "li" | "input"> {
  return {
    li: function MarkdownListItem({ node, children, ...props }) {
      const { text } = use(StreamingBlockContext);
      const listItemStart = node?.position?.start.offset;
      const markerOffset =
        typeof listItemStart === "number" ? findTaskListMarkerOffset(text, listItemStart) : null;
      return (
        <li {...props} data-task-marker-offset={markerOffset ?? undefined}>
          {renderSkillInlineMarkdownChildren(children, skills)}
        </li>
      );
    },
    input({ node: _node, type, checked, disabled: _disabled, ...props }) {
      if (type !== "checkbox" || !onTaskListChange) {
        return (
          <input
            {...props}
            type={type}
            checked={checked}
            disabled={_disabled}
            readOnly={type === "checkbox"}
          />
        );
      }
      return (
        <input
          {...props}
          type="checkbox"
          name="markdown-task"
          aria-label="Toggle task"
          checked={checked}
          onChange={(event) => {
            const markerOffset = Number(
              event.currentTarget.closest("li")?.dataset.taskMarkerOffset,
            );
            if (!Number.isSafeInteger(markerOffset)) return;
            onTaskListChange({ markerOffset, checked: event.currentTarget.checked });
          }}
        />
      );
    },
  };
}
