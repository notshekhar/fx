import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  type ElementNode,
} from "lexical";

import { splitPromptIntoComposerSegments } from "~/composer-editor-mentions";
import { formatProviderSkillDisplayName } from "~/providerSkillPresentation";
import { $createComposerContextNode } from "../composerContextNode";
import { $createComposerImageNode } from "./imageNode";
import { $createComposerMentionNode } from "./mentionNode";
import { $createComposerSkillNode, type ComposerSkillMetadata } from "./skillNode";

function $appendTextWithLineBreaks(parent: ElementNode, text: string): void {
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.length > 0) {
      parent.append($createTextNode(line));
    }
    if (index < lines.length - 1) {
      parent.append($createLineBreakNode());
    }
  }
}

export function $setComposerEditorPrompt(
  prompt: string,
  skillMetadata: ReadonlyMap<string, ComposerSkillMetadata>,
): void {
  const root = $getRoot();
  root.clear();
  const paragraph = $createParagraphNode();
  root.append(paragraph);

  const segments = splitPromptIntoComposerSegments(prompt);
  for (const segment of segments) {
    if (segment.type === "mention") {
      paragraph.append($createComposerMentionNode(segment.path, segment.source));
      continue;
    }
    if (segment.type === "image") {
      paragraph.append($createComposerImageNode(segment.id));
      continue;
    }
    if (segment.type === "context") {
      paragraph.append($createComposerContextNode(segment.href, segment.label));
      continue;
    }
    if (segment.type === "skill") {
      const metadata = skillMetadata.get(segment.name);
      paragraph.append(
        $createComposerSkillNode(
          segment.name,
          metadata?.label ?? formatProviderSkillDisplayName({ name: segment.name }),
          metadata?.description ?? null,
        ),
      );
      continue;
    }
    $appendTextWithLineBreaks(paragraph, segment.text);
  }
}
