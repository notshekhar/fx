import type { Components } from "react-markdown";
import { renderSkillInlineMarkdownChildren } from "../chat/SkillInlineText";
import { localImageUrl } from "../../lib/localImage";
import { machineIdOf } from "../../loop/machines";
import { MarkdownDetails } from "./MarkdownDetails";
import { MarkdownTable } from "./MarkdownTable";
import { codeBlockComponents } from "./codeBlockComponents";
import { linkComponents } from "./linkComponents";
import { taskListComponents } from "./taskListComponents";
import type { MarkdownComponentInputs } from "./types";

export function createMarkdownComponents(inputs: MarkdownComponentInputs): Components {
  const { skills, threadRef } = inputs;
  return {
    ...taskListComponents(inputs),
    ...linkComponents(inputs),
    ...codeBlockComponents(inputs),
    p({ node: _node, children, ...props }) {
      return <p {...props}>{renderSkillInlineMarkdownChildren(children, skills)}</p>;
    },
    table({ node: _node, ...props }) {
      return <MarkdownTable {...props} />;
    },
    details({ node: _node, children, open: detailsOpen }) {
      return <MarkdownDetails open={detailsOpen}>{children}</MarkdownDetails>;
    },
    img({ node: _node, src, alt, ...props }) {
      // A file path only loads through oren's image scheme.
      const local = typeof src === "string" ? localImageUrl(src, machineIdOf(threadRef?.environmentId)) : null;
      return (
        <img
          {...props}
          alt={alt ?? ""}
          className="max-h-96 max-w-full rounded-lg"
          loading="lazy"
          src={local ?? src}
        />
      );
    },
  };
}
