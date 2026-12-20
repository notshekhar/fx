/**
 * Reading an ePub: one chapter at a time in a sandboxed frame, in spine
 * order, with previous/next and a chapter list from the book's own table of
 * contents.
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

import { type EpubBook, openEpub } from "./epubBook";
import { renderEpubChapter } from "./epubChapter";
import { PreviewMessage, PreviewSpinner } from "./previewStates";

export function EpubViewer({ bytes }: { readonly bytes: Uint8Array }) {
  const book = useEpubBook(bytes);
  const [index, setIndex] = useState(0);
  if (book instanceof Error) return <PreviewMessage tone="error">{book.message}</PreviewMessage>;
  if (book === null) return <PreviewSpinner />;
  if (book.chapters.length === 0) return <PreviewMessage tone="muted">This ePub has no chapters.</PreviewMessage>;
  const chapter = book.chapters[Math.min(index, book.chapters.length - 1)]!;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-border/60 border-b px-2 py-1">
        <NavButton label="Previous chapter" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          <ChevronLeft className="size-3.5" />
        </NavButton>
        <Select value={String(index)} onValueChange={(value) => setIndex(Number(value))}>
          <SelectTrigger size="xs" className="min-w-0 flex-1">
            <SelectValue>{chapter.title}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {book.chapters.map((entry, position) => (
              <SelectItem key={entry.path} value={String(position)}>
                {entry.title}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <NavButton
          label="Next chapter"
          disabled={index >= book.chapters.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          <ChevronRight className="size-3.5" />
        </NavButton>
      </div>
      <ChapterFrame book={book} bytes={bytes} path={chapter.path} title={chapter.title} />
    </div>
  );
}

function ChapterFrame(props: { readonly book: EpubBook; readonly bytes: Uint8Array; readonly path: string; readonly title: string }) {
  const html = useChapterHtml(props.book, props.bytes, props.path);
  if (html instanceof Error) return <PreviewMessage tone="error">{html.message}</PreviewMessage>;
  if (html === null) return <PreviewSpinner />;
  // An empty sandbox: no scripts, no navigation out, no same-origin access.
  return <iframe className="min-h-0 w-full flex-1 border-0" sandbox="" srcDoc={html} title={props.title} />;
}

function useEpubBook(bytes: Uint8Array): EpubBook | Error | null {
  const [book, setBook] = useState<EpubBook | Error | null>(null);
  useEffect(() => {
    let live = true;
    setBook(null);
    openEpub(bytes)
      .then((opened) => live && setBook(opened))
      .catch((error: unknown) => live && setBook(error instanceof Error ? error : new Error(String(error))));
    return () => {
      live = false;
    };
  }, [bytes]);
  return book;
}

function useChapterHtml(book: EpubBook, bytes: Uint8Array, path: string): string | Error | null {
  const [html, setHtml] = useState<string | Error | null>(null);
  useEffect(() => {
    let live = true;
    setHtml(null);
    const style = getComputedStyle(document.body);
    renderEpubChapter(bytes, book.entries, path, { foreground: style.color, background: style.backgroundColor })
      .then((rendered) => live && setHtml(rendered))
      .catch((error: unknown) => live && setHtml(error instanceof Error ? error : new Error(String(error))));
    return () => {
      live = false;
    };
  }, [book, bytes, path]);
  return html;
}

function NavButton(props: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}
