import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { LoopToolGroupRow } from "./LoopToolGroupRow";

const markup = (props: Partial<{ working: boolean; running: boolean }> = {}) =>
  renderToStaticMarkup(
    <LoopToolGroupRow
      sentence="Thought twice, read 3 files"
      shown={props.running ? <div>bash sleep 2</div> : undefined}
      working={props.working ?? false}
    >
      <div>src/app.ts</div>
    </LoopToolGroupRow>,
  );

describe("a folded run of work", () => {
  it("reads as one line saying what it did", () => {
    const html = markup();
    expect(html).toContain("Thought twice, read 3 files");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("loop-gen-shimmer");
  });

  it("shimmers while the turn is on it", () => {
    expect(markup({ working: true })).toContain("loop-gen-shimmer");
  });

  it("hides the steps until the header is opened", () => {
    expect(markup()).not.toContain("src/app.ts");
  });

  it("keeps the step running right now on screen under a closed header", () => {
    const html = markup({ working: true, running: true });
    expect(html).toContain("bash sleep 2");
    expect(html).not.toContain("src/app.ts");
  });
});
