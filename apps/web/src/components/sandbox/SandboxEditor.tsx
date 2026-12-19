/**
 * The sandbox's code editor: the same `@pierre/diffs` editor the file view
 * edits with, so it highlights, scrolls and themes exactly like a file does.
 * The language comes from the file name, so switching JS ↔ TS rehighlights.
 */
import type { SandboxLanguage } from "~/loop/transport";
import { Editor } from "@pierre/diffs/editor";
import { EditProvider, File, Virtualizer } from "@pierre/diffs/react";
import { useEffect, useMemo, useRef } from "react";

import { useTheme } from "~/hooks/useTheme";
import { FILE_VIEW_UNSAFE_CSS } from "~/lib/diffPanelCss";
import { resolveDiffThemeName } from "~/lib/diffRendering";

import { useDiffWorkers } from "../diffWorkerDemand";
import { fileContentRevision } from "../files/fileContentRevision";

const FILE_NAME: Record<SandboxLanguage, string> = {
  javascript: "script.js",
  typescript: "script.ts",
};

export function SandboxEditor(props: {
  sandboxId: string;
  language: SandboxLanguage;
  code: string;
  onChange: (code: string) => void;
}) {
  const { sandboxId, language, code } = props;
  const diffsReady = useDiffWorkers();
  const { resolvedTheme } = useTheme();
  // The editor is made once; it reaches the current handler through a ref.
  const onChange = useRef(props.onChange);
  useEffect(() => {
    onChange.current = props.onChange;
  }, [props.onChange]);
  const editor = useMemo(
    () =>
      new Editor({
        persistState: true,
        persistStateStorage: "inMemory",
        onChange: (file) => onChange.current(file.contents),
      }),
    [],
  );
  useEffect(() => () => editor.cleanUp(), [editor]);

  if (!diffsReady) return null;
  const name = FILE_NAME[language];
  // Typing round-trips through the store back into `code`; reusing the
  // editor's own key for its own text keeps the caret where it is.
  const current = editor.getFile();
  const cacheKey =
    current?.contents === code && current.name === name && current.cacheKey
      ? current.cacheKey
      : `sandbox:${sandboxId}:${name}:${fileContentRevision(code)}`;
  return (
    <EditProvider editor={editor}>
      <Virtualizer
        className="min-h-0 flex-1 overflow-auto"
        config={{ overscrollSize: 600, intersectionObserverMargin: 1200 }}
      >
        <File
          file={{ name, contents: code, cacheKey }}
          options={{
            disableFileHeader: true,
            overflow: "scroll",
            theme: resolveDiffThemeName(resolvedTheme),
            themeType: resolvedTheme,
            unsafeCSS: FILE_VIEW_UNSAFE_CSS,
          }}
          className="min-h-full"
          contentEditable
        />
      </Virtualizer>
    </EditProvider>
  );
}
