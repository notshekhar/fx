import { LexicalComposer, type InitialConfigType } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { PlainTextPlugin } from "@lexical/react/LexicalPlainTextPlugin";
import { type ServerProviderSkill } from "@loop/contracts";
import { useMemo, useRef } from "react";

import { cn } from "~/lib/utils";
import { ComposerCaretPlugin } from "./composerEditor/CaretPlugin";
import {
  ComposerCommandKeyPlugin,
  type ComposerCommandKeyHandler,
} from "./composerEditor/CommandKeyPlugin";
import { ComposerEditorKeysPlugin } from "./composerEditor/EditorKeysPlugin";
import { ComposerHomeEndKeyPlugin } from "./composerEditor/HomeEndKeyPlugin";
import {
  ComposerImageNode,
  ComposerInlineImagesContext,
  type ComposerInlineImage,
} from "./composerEditor/imageNode";
import {
  ComposerChipSelectionPlugin,
  ComposerInlineTokenArrowPlugin,
  ComposerInlineTokenBackspacePlugin,
  ComposerInlineTokenPastePlugin,
  ComposerInlineTokenSelectionNormalizePlugin,
} from "./composerEditor/InlineTokenPlugins";
import { ComposerMentionNode } from "./composerEditor/mentionNode";
import { $setComposerEditorPrompt } from "./composerEditor/promptContent";
import { ComposerSkillNode, skillMetadataByName } from "./composerEditor/skillNode";
import { ComposerSurroundSelectionPlugin } from "./composerEditor/SurroundSelectionPlugin";
import {
  usePromptEditorState,
  type ComposerPromptChangeHandler,
  type ComposerPromptEditorHandle,
} from "./composerEditor/usePromptEditorState";
import { ComposerContextNode } from "./composerContextNode";

export type { ComposerPromptEditorHandle } from "./composerEditor/usePromptEditorState";

const COMPOSER_EDITOR_HMR_KEY = `composer-editor-${Math.random().toString(36).slice(2)}`;

interface ComposerPromptEditorProps {
  value: string;
  cursor: number;
  /** Whose prompt this is: ⌘Z never goes back past a change of it. */
  historyKey: string;
  skills: ReadonlyArray<ServerProviderSkill>;
  disabled: boolean;
  placeholder: string;
  className?: string;
  onChange: ComposerPromptChangeHandler;
  onCommandKeyDown?: ComposerCommandKeyHandler;
  onPaste: React.ClipboardEventHandler<HTMLElement>;
  editorRef: React.RefObject<ComposerPromptEditorHandle | null>;
  /** The images the prompt's inline chips draw. */
  images?: ReadonlyArray<ComposerInlineImage>;
  onOpenImage?: (id: string) => void;
}

function ComposerPromptEditorInner({
  value,
  cursor,
  historyKey,
  skills,
  disabled,
  placeholder,
  className,
  onChange,
  onCommandKeyDown,
  onPaste,
  editorRef,
}: Omit<ComposerPromptEditorProps, "images" | "onOpenImage">) {
  const { history, handleEditorChange } = usePromptEditorState({
    value,
    cursor,
    historyKey,
    skills,
    disabled,
    onChange,
    editorRef,
  });

  return (
    <div className="relative">
      <PlainTextPlugin
        contentEditable={
          <ContentEditable
            className={cn(
              "block max-h-50 min-h-17.5 w-full overflow-y-auto whitespace-pre-wrap wrap-break-word bg-transparent caret-transparent text-[16px] leading-relaxed text-foreground focus:outline-none sm:text-[14px]",
              className,
            )}
            data-testid="composer-editor"
            aria-placeholder={placeholder}
            placeholder={<span />}
            onPaste={onPaste}
          />
        }
        placeholder={
          <div className="pointer-events-none absolute inset-0 text-[16px] leading-relaxed text-muted-foreground/80 sm:text-[14px]">
            {placeholder}
          </div>
        }
        ErrorBoundary={LexicalErrorBoundary}
      />
      <OnChangePlugin onChange={handleEditorChange} />
      <ComposerCommandKeyPlugin {...(onCommandKeyDown ? { onCommandKeyDown } : {})} />
      <ComposerSurroundSelectionPlugin skills={skills} />
      <ComposerHomeEndKeyPlugin />
      <ComposerEditorKeysPlugin />
      <ComposerCaretPlugin />
      <ComposerInlineTokenArrowPlugin />
      <ComposerInlineTokenSelectionNormalizePlugin />
      <ComposerInlineTokenBackspacePlugin />
      <ComposerInlineTokenPastePlugin />
      <ComposerChipSelectionPlugin />
      <HistoryPlugin externalHistoryState={history} />
    </div>
  );
}

export function ComposerPromptEditor({
  images,
  onOpenImage,
  ...editorProps
}: ComposerPromptEditorProps) {
  const inlineImages = useMemo(
    () => ({ images: new Map((images ?? []).map((image) => [image.id, image])), onOpen: onOpenImage }),
    [images, onOpenImage],
  );
  const initialValueRef = useRef(editorProps.value);
  const initialSkillMetadataRef = useRef(skillMetadataByName(editorProps.skills));
  const initialConfig = useMemo<InitialConfigType>(
    () => ({
      namespace: "loop-composer-editor",
      editable: true,
      nodes: [ComposerMentionNode, ComposerSkillNode, ComposerImageNode, ComposerContextNode],
      editorState: () => {
        $setComposerEditorPrompt(initialValueRef.current, initialSkillMetadataRef.current);
      },
      onError: (error) => {
        throw error;
      },
    }),
    [],
  );

  return (
    <LexicalComposer key={COMPOSER_EDITOR_HMR_KEY} initialConfig={initialConfig}>
      <ComposerInlineImagesContext.Provider value={inlineImages}>
        <ComposerPromptEditorInner {...editorProps} />
      </ComposerInlineImagesContext.Provider>
    </LexicalComposer>
  );
}
