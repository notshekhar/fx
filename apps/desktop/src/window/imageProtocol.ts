/**
 * Local images in the chat — an image an agent generated, a markdown image
 * with a file path — served to the renderer on `fx-image://`.
 *
 * The renderer runs on `app://` under a policy that takes images only from
 * itself, `data:` and `blob:`, so a `file://` image never loads. This scheme
 * serves image files and nothing else: anything without an image extension is
 * not found. The web side builds the URLs (apps/web/src/lib/localImage.ts).
 */
import { protocol, type CustomScheme } from "electron";
import { readFile } from "node:fs/promises";
import { extname, isAbsolute } from "node:path";

export const IMAGE_SCHEME = "fx-image";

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

/** Call once the app is ready. */
export function handleImageScheme(): void {
  protocol.handle(IMAGE_SCHEME, serveImage);
}

async function serveImage(request: Request): Promise<Response> {
  const path = decodeURIComponent(new URL(request.url).pathname);
  const type = IMAGE_TYPES[extname(path).toLowerCase()];
  if (!type || !isAbsolute(path)) return new Response(null, { status: 404 });
  try {
    return new Response(await readFile(path), { headers: { "content-type": type } });
  } catch {
    return new Response(null, { status: 404 });
  }
}
