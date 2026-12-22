import { inlineImageToken } from "@loop/shared/composerInlineTokens";
import {
  $applyNodeReplacement,
  DecoratorNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import { createContext, useContext } from "react";

type SerializedComposerImageNode = Spread<
  { imageId: string; type: "composer-image"; version: 1 },
  SerializedLexicalNode
>;

/** An image the composer holds, as its inline chip draws it. */
export interface ComposerInlineImage {
  readonly id: string;
  readonly name: string;
  readonly previewUrl: string;
}

/** The composer's images by id, and how to open one, for the inline chips. */
export const ComposerInlineImagesContext = createContext<{
  readonly images: ReadonlyMap<string, ComposerInlineImage>;
  readonly onOpen: ((id: string) => void) | undefined;
}>({ images: new Map(), onOpen: undefined });

/** An image pasted into the prompt, drawn where it was pasted (as Delta does). */
function ComposerImageDecorator(props: { id: string }) {
  const { images, onOpen } = useContext(ComposerInlineImagesContext);
  const image = images.get(props.id);
  return (
    <span
      className="mx-0.5 inline-flex h-6 items-center gap-1 rounded-md border border-border/70 bg-muted/50 p-0.5 pe-1.5 align-middle text-[12px] leading-none text-muted-foreground"
      contentEditable={false}
      spellCheck={false}
      data-composer-image-chip="true"
      title={image?.name ?? "Image"}
    >
      {image?.previewUrl ? (
        <button
          type="button"
          tabIndex={-1}
          className="size-5 cursor-zoom-in overflow-hidden rounded-sm"
          aria-label={`Preview ${image.name}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onOpen?.(props.id)}
        >
          <img src={image.previewUrl} alt="" className="size-full object-cover" />
        </button>
      ) : (
        <span className="size-5 animate-pulse rounded-sm bg-muted" />
      )}
      <span>Image</span>
    </span>
  );
}

export class ComposerImageNode extends DecoratorNode<React.ReactElement> {
  __imageId: string;

  static override getType(): string {
    return "composer-image";
  }

  static override clone(node: ComposerImageNode): ComposerImageNode {
    return new ComposerImageNode(node.__imageId, node.__key);
  }

  static override importJSON(serializedNode: SerializedComposerImageNode): ComposerImageNode {
    return $createComposerImageNode(serializedNode.imageId).updateFromJSON(serializedNode);
  }

  constructor(imageId: string, key?: NodeKey) {
    super(key);
    this.__imageId = imageId;
  }

  override exportJSON(): SerializedComposerImageNode {
    return { ...super.exportJSON(), imageId: this.__imageId, type: "composer-image", version: 1 };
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
    return inlineImageToken(this.__imageId);
  }

  override isInline(): true {
    return true;
  }

  override decorate(): React.ReactElement {
    return <ComposerImageDecorator id={this.__imageId} />;
  }
}

export function $createComposerImageNode(imageId: string): ComposerImageNode {
  return $applyNodeReplacement(new ComposerImageNode(imageId));
}
