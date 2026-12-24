import type { RequestDraft } from "@oren/api-client";
import { EMPTY_DRAFT } from "@oren/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => ({ request: vi.fn(), saveRequest: vi.fn() }));
vi.mock("./client", () => ({ filesApi: files }));

import { documents, editDocument, ensureDocument, isUnsaved, rereadDocument, saveDocument } from "./documents";

const draft = (url: string): RequestDraft => ({ ...EMPTY_DRAFT, url });
const settle = () => new Promise((resolve) => setTimeout(resolve));

async function opened(tabId: string) {
  files.request.mockResolvedValue({ draft: draft("one"), revision: "1" });
  ensureDocument(tabId, "request", "/c", "/c/a.yml");
  await settle();
}

const type = (tabId: string, url: string) => editDocument<"request">(tabId, (current) => ({ ...current, url }));

beforeEach(() => {
  files.request.mockReset();
  files.saveRequest.mockReset();
});

describe("a file changed elsewhere", () => {
  it("is taken over while nothing is typed", async () => {
    await opened("a");
    files.request.mockResolvedValue({ draft: draft("two"), revision: "2" });
    rereadDocument("a");
    await settle();
    expect(documents.get("a")).toMatchObject({ draft: { url: "two" }, revision: "2" });
  });

  it("never replaces what is typed, and saving over it has to be asked for", async () => {
    await opened("b");
    type("b", "mine");
    files.request.mockResolvedValue({ draft: draft("theirs"), revision: "2" });
    rereadDocument("b");
    await settle();
    expect(documents.get("b")).toMatchObject({ draft: { url: "mine" }, revision: "1" });

    files.saveRequest.mockResolvedValueOnce({ conflict: true });
    expect(await saveDocument("b")).toBeNull();
    expect(documents.get("b")).toMatchObject({ conflict: true, draft: { url: "mine" } });

    files.saveRequest.mockResolvedValueOnce({ draft: draft("mine"), revision: "3", path: "/c/a.yml" });
    expect(await saveDocument("b", true)).toBe("/c/a.yml");
    expect(files.saveRequest).toHaveBeenLastCalledWith(expect.objectContaining({ force: true, revision: "1" }));
    expect(isUnsaved(documents.get("b"))).toBe(false);
  });
});

it("keeps what is typed while a save is on its way", async () => {
  await opened("c");
  type("c", "first");
  let finish = (_: unknown) => {};
  files.saveRequest.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const saving = saveDocument("c");
  type("c", "second");
  finish({ draft: draft("first"), revision: "2", path: "/c/b.yml" });
  await saving;
  expect(documents.get("c")).toMatchObject({ draft: { url: "second" }, saved: { url: "first" }, path: "/c/b.yml" });
  expect(isUnsaved(documents.get("c"))).toBe(true);
});
