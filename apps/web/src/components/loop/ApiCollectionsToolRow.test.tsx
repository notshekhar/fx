import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { API_COLLECTIONS_TOOL, ApiCollectionsToolRow } from "./ApiCollectionsToolRow";
import type { LoopToolEntry } from "./loopEntry";
import { isOrenSurfaceTool } from "./OrenToolRow";

const REQUEST = { name: "Create user", type: "http", method: "POST", project: "/p", root: "/p/API", path: "/p/API/Create user.yml", collection: "Shop" };

describe("ApiCollectionsToolRow", () => {
  const draw = (action: string, tool: Partial<LoopToolEntry>) =>
    renderToStaticMarkup(<ApiCollectionsToolRow tool={{ name: API_COLLECTIONS_TOOL, isError: false, isPartial: false, args: { action, name: "Create user" }, ...tool } as LoopToolEntry} />);

  it("shows a request that was added as something to open", () => {
    const html = draw("add_request", { output: JSON.stringify(REQUEST) });
    expect(isOrenSurfaceTool(API_COLLECTIONS_TOOL)).toBe(true);
    for (const text of ["<button", "Added", "POST", "Create user", "Shop"]) expect(html).toContain(text);
  });

  it("doesn't offer to open one that was deleted", () => {
    const html = draw("delete_request", { output: JSON.stringify(REQUEST) });
    expect(html).toContain("Deleted");
    expect(html).not.toContain("<button");
  });

  it("names what isn't a request, once, with what there is to say about it", () => {
    const html = draw("delete_collection", { output: JSON.stringify({ name: "Shop", collection: "Shop", note: "Its files were left." }) });
    expect(html.match(/Shop/g)).toHaveLength(1);
    expect(html).toContain("Its files were left.");
  });

  it("says so while it runs, and when it couldn't", () => {
    expect(draw("set_variables", { isPartial: true })).toContain("Setting variables");
    const failed = draw("add_request", { isError: true, output: "url or curl is required" });
    for (const text of ["add the request", "url or curl is required"]) expect(failed).toContain(text);
  });
});
