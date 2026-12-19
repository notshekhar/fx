import type { ToolPart, TranscriptPart } from "@loop/transcript";
import { describe, expect, it } from "vite-plus/test";

import { groupAgentSubagents } from "./agentSubagents";

const A = "75c24c27-0fcc-4941-85be-97b51661eae0";
const B = "199abced-e310-4eaa-a8d8-8a725ec4f9c0";
const IMAGE = "/Users/me/.gemini/antigravity-cli/brain/root/concept_01_pod_hall_1797708019536.jpg";

const tool = (toolCallId: string, toolName: string, input: unknown, output = ""): ToolPart => ({
  type: `tool-${toolName}`,
  toolCallId,
  toolName,
  state: "output-available",
  input,
  output,
});

/** A reply shaped like a saved Antigravity thread: two subagents started, their calls streamed in after. */
const REPLY: TranscriptPart[] = [
  tool("call_1", "invoke_subagent", { Prompt: "Make the pod hall frame", Role: "Image Generator", TypeName: "image-generator" }),
  tool("call_2", "invoke_subagent", { Prompt: "Make the monolith frame" }),
  { type: "text", text: "Cooking 2 frames.", state: "done" },
  tool(`${A}:call_9`, "generate_image", { ImageName: "concept_01_pod_hall" }, IMAGE),
  tool(`${B}:call_8`, "bash", { command: "ls" }, "x"),
  tool(`${A}:call_7`, "send_message", { Message: "Saved the pod hall frame." }),
];

describe("groupAgentSubagents", () => {
  it("turns each invoke_subagent into a subagent row holding the calls of the subagent it started", () => {
    const placed = groupAgentSubagents(REPLY, false);
    expect(placed.map(({ index, part }) => [index, part.type])).toEqual([
      [0, "tool-task"],
      [1, "tool-task"],
      [2, "text"],
      // The picture stays where it was made; the bash call and the report live in their rows.
      [3, "tool-generate_image"],
    ]);
    const [first, second] = placed.map(({ part }) => part as ToolPart);
    expect(first).toMatchObject({
      toolName: "task",
      input: { description: "Image Generator", agent: "image-generator", prompt: "Make the pod hall frame" },
      output: "Saved the pod hall frame.",
      subagent: { finished: true, steps: [{ type: "tool", name: "generate_image" }] },
    });
    expect(second).toMatchObject({ input: { agent: "subagent" }, subagent: { finished: true, steps: [{ name: "bash" }] } });
  });

  it("keeps a subagent that hasn't reported running while the turn runs", () => {
    const placed = groupAgentSubagents(REPLY, true);
    expect(placed[0]?.part).toMatchObject({ state: "output-available", subagent: { finished: true } });
    expect(placed[1]?.part).toMatchObject({ state: "input-available", subagent: { finished: false, current: "bash" } });
  });

  it("leaves a reply with no invoke_subagent as it was", () => {
    const parts = [tool(`${A}:call_1`, "bash", { command: "ls" })];
    expect(groupAgentSubagents(parts, false)).toEqual([{ index: 0, part: parts[0] }]);
  });

  it("gives each subagent to the call that started it even when they start out of order", () => {
    const invoke = (id: string, Role: string) =>
      tool(id, "invoke_subagent", { Role, TypeName: "image-generator", Prompt: `Render the ${Role.toLowerCase()} frame in brushed sci-fi metal` });
    const parts = [
      invoke("call_1", "Pod Hall"),
      invoke("call_2", "Golden Orbit"),
      tool(`${B}:call_8`, "generate_image", { ImageName: "concept_02_golden_orbit", Prompt: "brushed sci-fi metal" }),
      tool(`${A}:call_9`, "generate_image", { ImageName: "concept_01_pod_hall", Prompt: "brushed sci-fi metal" }),
    ];
    const rows = groupAgentSubagents(parts, false).map(({ part }) => part as ToolPart);
    const names = (row: ToolPart | undefined) => row?.subagent?.steps.map((step) => (step as { input: { ImageName: string } }).input.ImageName);
    expect(names(rows[0])).toEqual(["concept_01_pod_hall"]);
    expect(names(rows[1])).toEqual(["concept_02_golden_orbit"]);
  });
});

