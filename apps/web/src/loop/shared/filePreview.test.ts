import { describe, expect, it } from "vite-plus/test";

import { isWorkspaceImagePreviewPath } from "./filePreview.ts";

describe("workspace file previews", () => {
  it.each([
    "icon.png",
    "photo.JPEG",
    "animation.gif",
    "vector.svg#mark",
    "texture.webp",
    "image.avif",
  ])("recognizes image preview path %s", (path) => {
    expect(isWorkspaceImagePreviewPath(path)).toBe(true);
  });
});
