/** fx's inline UI: the guide an agent reads before drawing with json-render. */
import { textResult, type FxTool } from "../protocol.js";
import { uiGuide } from "../uiGuide.js";

export function uiTools(): FxTool[] {
  return [
    {
      name: "ui_guide",
      description:
        "How to draw live UI in your reply: the ```spec block format and every component you can use. " +
        "Call it once per thread before your first UI block.",
      inputSchema: { type: "object", properties: {} },
      run: () => textResult(uiGuide()),
    },
  ];
}
