/**
 * The composer's chip for a thread, project, model or pull request picked
 * from the `@` / `#` menu. It stands for the `oren-context://` link the message
 * carries, which is what it serializes back to.
 */
import { parseContextHref } from "@loop/transcript";
import {
  $applyNodeReplacement,
  DecoratorNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import type { ReactElement } from "react";

import { ContextChip } from "./chat/ContextChip";

type SerializedComposerContextNode = Spread<
  { href: string; label: string; type: "composer-context"; version: 1 },
  SerializedLexicalNode
>;

export class ComposerContextNode extends DecoratorNode<ReactElement> {
  __href: string;
  __label: string;

  static override getType(): string {
    return "composer-context";
  }

  static override clone(node: ComposerContextNode): ComposerContextNode {
    return new ComposerContextNode(node.__href, node.__label, node.__key);
  }

  static override importJSON(serializedNode: SerializedComposerContextNode): ComposerContextNode {
    return $createComposerContextNode(serializedNode.href, serializedNode.label).updateFromJSON(serializedNode);
  }

  constructor(href: string, label: string, key?: NodeKey) {
    super(key);
    this.__href = href;
    this.__label = label;
  }

  override exportJSON(): SerializedComposerContextNode {
    return { ...super.exportJSON(), href: this.__href, label: this.__label, type: "composer-context", version: 1 };
  }

  override createDOM(): HTMLElement {
    const dom = document.createElement("span");
    dom.className = "composer-inline-chip relative inline-flex align-middle leading-none";
    return dom;
  }

  override updateDOM(): false {
    return false;
  }

  override getTextContent(): string {
    return `[${this.__label}](${this.__href})`;
  }

  override isInline(): true {
    return true;
  }

  override decorate(): ReactElement {
    const reference = parseContextHref(this.__href);
    return reference ? <ContextChip reference={reference} label={this.__label} variant="composer" /> : <span>{this.__label}</span>;
  }
}

export function $createComposerContextNode(href: string, label: string): ComposerContextNode {
  return $applyNodeReplacement(new ComposerContextNode(href, label));
}
