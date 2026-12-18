/**
 * A ```spec fence drawn through the chat's real markdown renderer: it must
 * reach the UI while the reply is still streaming (the fence not closed yet),
 * and fall back to a code block when it holds no UI.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import ChatMarkdown from "../../ChatMarkdown";

const ROOT = '{"op":"add","path":"/root","value":"main"}';
const STACK =
  '{"op":"add","path":"/elements/main","value":{"type":"Stack","props":{},"children":["figure"]}}';
const FIGURE =
  '{"op":"add","path":"/elements/figure","value":{"type":"Text","props":{"content":{"$state":"/latency"}},"children":[]}}';
const STATE = '{"op":"add","path":"/state/latency","value":"310 ms"}';

const reply = (lines: string[], closed: boolean) =>
  ["Here is the latency:", "", "```spec", ...lines, ...(closed ? ["```"] : [])].join("\n");

const draw = (text: string, isStreaming: boolean) =>
  renderToStaticMarkup(<ChatMarkdown text={text} cwd="/work" isStreaming={isStreaming} />);

describe("a ```spec fence in a reply", () => {
  it("draws as UI while the fence is still open", () => {
    const html = draw(reply([ROOT, STACK, FIGURE, STATE, '{"op":"add","pa'], false), true);
    expect(html).toContain("data-fx-ui");
    expect(html).toContain("310 ms");
    expect(html).not.toContain("&quot;op&quot;");
  });

  it("draws the finished UI without the streaming hint", () => {
    const html = draw(reply([ROOT, STACK, FIGURE, STATE], true), false);
    expect(html).toContain("310 ms");
    expect(html).not.toContain("drawing…");
  });

  it("shows a fence with no UI in it as code", () => {
    const html = draw(reply(["just some text"], true), false);
    expect(html).not.toContain("data-fx-ui");
    expect(html).toContain("just some text");
  });
});
