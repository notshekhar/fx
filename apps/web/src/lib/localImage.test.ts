import { describe, expect, it } from "vite-plus/test";

import { generatedImageOf, localImageUrl } from "./localImage";

describe("localImageUrl", () => {
  it("serves a local image path or file URL through oren's image scheme, encoded", () => {
    expect(localImageUrl("/Users/me/brain/red circle_1.jpg")).toBe("oren-image://local/Users/me/brain/red%20circle_1.jpg");
    expect(localImageUrl("file:///Users/me/shot%201.PNG")).toBe("oren-image://local/Users/me/shot%201.PNG");
    expect(localImageUrl("  /tmp/a.webp\n")).toBe("oren-image://local/tmp/a.webp");
  });

  it("names the other machine a file is on", () => {
    expect(localImageUrl("/tmp/a.png", "0b1c-studio")).toBe("oren-image://0b1c-studio/tmp/a.png");
  });

  it("leaves anything that isn't a local image alone", () => {
    expect(localImageUrl("https://example.com/a.png")).toBeNull();
    expect(localImageUrl("//cdn.example.com/a.png")).toBeNull();
    expect(localImageUrl("/Users/me/notes.txt")).toBeNull();
    expect(localImageUrl("relative/a.png")).toBeNull();
    expect(localImageUrl("/a.png\n/b.png")).toBeNull();
  });
});

describe("generatedImageOf", () => {
  const image = "/Users/me/.oren/attachments/t/call-0.png";

  it("is the picture an agent made, whatever its tool is called", () => {
    for (const name of ["generate_image", "imagegen", "image_generation", "image_gen", "generateImage", "studio__edit_image", "create_image"]) {
      expect(generatedImageOf({ name, output: image })).toBe(image);
    }
    expect(generatedImageOf({ name: "generate_image", output: `Revised prompt: a red cat\n${image}` })).toBe(image);
  });

  it("is nothing for a picture the agent only looked at, or one not made yet", () => {
    for (const name of ["read", "view_image", "device_screenshot", "image_maker__get_file", "bash"]) {
      expect(generatedImageOf({ name, output: image })).toBeNull();
    }
    expect(generatedImageOf({ name: "generate_image" })).toBeNull();
    expect(generatedImageOf({ name: "generate_image", output: "Blocked by the safety filter" })).toBeNull();
  });
});
