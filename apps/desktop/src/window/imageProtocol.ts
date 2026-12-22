/**
 * Local images in the chat — an image an agent generated, a markdown image
 * with a file path — served to the renderer on `oren-image://`.
 *
 * The renderer runs on `app://` under a policy that takes images only from
 * itself, `data:` and `blob:`, so a `file://` image never loads. This scheme
 * serves image files and nothing else: anything without an image extension is
 * not found. The web side builds the URLs (apps/web/src/lib/localImage.ts),
 * whose host says which machine has the file: `local`, or another one's id.
 */
import { protocol, type CustomScheme } from "electron";
import { readFile } from "node:fs/promises";
import { extname, isAbsolute } from "node:path";

export const IMAGE_SCHEME = "oren-image";

/** Registered with the renderer's scheme: Electron takes all privileged schemes in one call. */
export const IMAGE_SCHEME_PRIVILEGES: CustomScheme = {
  scheme: IMAGE_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true },
};

const IMAGE_TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

const THIS_MACHINE = "local";

/** Bytes of an image on another machine: a thread there shows that machine's files. */
export type ReadElsewhere = (machineId: string, path: string) => Promise<Uint8Array | null>;

/** Call once the app is ready. */
export function handleImageScheme(readElsewhere: ReadElsewhere): void {
  protocol.handle(IMAGE_SCHEME, (request) => serveImage(request, readElsewhere));
}

async function serveImage(request: Request, readElsewhere: ReadElsewhere): Promise<Response> {
  const { host, pathname } = new URL(request.url);
  const path = decodeURIComponent(pathname);
  const type = IMAGE_TYPES[extname(path).toLowerCase()];
  if (!type || !isAbsolute(path)) return new Response(null, { status: 404 });
  const bytes = await (host === THIS_MACHINE ? readFile(path) : readElsewhere(host, path)).catch(() => null);
  return bytes ? new Response(new Uint8Array(bytes), { headers: { "content-type": type } }) : new Response(null, { status: 404 });
}
