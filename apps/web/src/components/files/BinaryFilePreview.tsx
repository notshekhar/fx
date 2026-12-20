/**
 * The Files panel's binary documents: PDF, ZIP and ePub.
 *
 * Bytes come the way images do — `assets.createUrl` turns the desktop's read
 * into a blob URL — so no new transport is needed: PDF shows that URL in
 * Chromium's own viewer (measured on Electron 40: a blob PDF in an iframe
 * renders with no extra window setting), ZIP and ePub read it back as bytes
 * and open the archive here.
 */
import type { EnvironmentId, ScopedThreadRef } from "@loop/contracts";
import { useEffect, useState } from "react";

import { useAssetUrlState } from "~/assets/assetUrls";

import { EpubViewer } from "./EpubViewer";
import type { BinaryPreviewKind } from "./filePreviewMode";
import { PreviewMessage, PreviewSpinner } from "./previewStates";
import { ZipViewer } from "./ZipViewer";

export function BinaryFilePreview(props: {
  readonly kind: BinaryPreviewKind;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly absolutePath: string;
  readonly name: string;
}) {
  const asset = useAssetUrlState(props.environmentId, {
    _tag: "workspace-file",
    threadId: props.threadRef.threadId,
    path: props.absolutePath,
  });
  if (asset._tag === "Failure") return <PreviewMessage tone="error">Unable to load {props.name}.</PreviewMessage>;
  if (asset._tag === "Loading") return <PreviewSpinner />;
  if (props.kind === "pdf") {
    // No sandbox attribute: Chromium refuses to run its PDF viewer in one.
    return <iframe className="min-h-0 w-full flex-1 border-0 bg-background" src={asset.url} title={props.name} />;
  }
  return <ArchivePreview kind={props.kind} url={asset.url} name={props.name} />;
}

function ArchivePreview({ kind, url, name }: { readonly kind: "zip" | "epub"; readonly url: string; readonly name: string }) {
  const bytes = useBlobBytes(url);
  if (bytes instanceof Error) return <PreviewMessage tone="error">{bytes.message}</PreviewMessage>;
  if (bytes === null) return <PreviewSpinner />;
  return kind === "zip" ? <ZipViewer bytes={bytes} name={name} /> : <EpubViewer bytes={bytes} />;
}

function useBlobBytes(url: string): Uint8Array | Error | null {
  const [bytes, setBytes] = useState<Uint8Array | Error | null>(null);
  useEffect(() => {
    let live = true;
    setBytes(null);
    fetch(url)
      .then((response) => response.arrayBuffer())
      .then((buffer) => live && setBytes(new Uint8Array(buffer)))
      .catch((error: unknown) => live && setBytes(error instanceof Error ? error : new Error(String(error))));
    return () => {
      live = false;
    };
  }, [url]);
  return bytes;
}
