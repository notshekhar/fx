import { expect, it } from "vitest";

import { formatXml } from "./xml";

it("puts each element on a line, with short text beside its tag", () => {
  expect(formatXml('<?xml version="1.0"?><a><b x="1">text</b><c/><d><e></e></d></a>')).toBe('<?xml version="1.0"?>\n<a>\n  <b x="1">text</b>\n  <c/>\n  <d>\n    <e></e>\n  </d>\n</a>');
  expect(formatXml("<p>hi<br>there</p>")).toBe("<p>hi\n  <br>\n  there\n</p>");
});
