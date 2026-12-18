import { describe, expect, it } from "vite-plus/test";

import { promptContentOf, promptFieldsOf } from "./PromptCard";

describe("prompt forms", () => {
  it("reads Claude's AskUserQuestion: radios, checkboxes, Other beside each, previews", () => {
    const fields = promptFieldsOf({
      type: "object",
      properties: {
        question_0: {
          type: "string",
          title: "Placement",
          description: "Where should it appear?",
          oneOf: [
            { const: "Inline", title: "Inline", description: "In the chat", _meta: { "_claude/askUserQuestionOption": { preview: "<card/>" } } },
            { const: "Popup", title: "Popup" },
          ],
        },
        question_0_custom: { type: "string", title: "Other", description: "Type your own answer" },
        question_1: { type: "array", title: "Features", items: { anyOf: [{ const: "A", title: "A" }, { const: "B", title: "B" }] } },
        question_1_custom: { type: "string", title: "Other" },
      },
    });
    expect(fields.map((field) => [field.key, field.type, field.companion?.key])).toEqual([
      ["question_0", "single", "question_0_custom"],
      ["question_1", "multi", "question_1_custom"],
    ]);
    expect(fields[0]!.heading).toBe("Placement");
    expect(fields[0]!.question).toBe("Where should it appear?");
    expect(fields[0]!.choices[0]).toEqual({ value: "Inline", label: "Inline", description: "In the chat", preview: "<card/>" });
    expect(
      promptContentOf(fields, { question_0: "Inline", question_0_custom: "  near the input ", question_1: ["A", "B"], question_1_custom: "" }),
    ).toEqual({ question_0: "Inline", question_0_custom: "near the input", question_1: ["A", "B"] });
  });

  it("reads Codex's request_user_input: question as title, note fields, secrets, required", () => {
    const fields = promptFieldsOf({
      type: "object",
      required: ["db", "token"],
      properties: {
        db: {
          type: "string",
          title: "Which database?",
          description: "Storage",
          oneOf: [{ const: "Postgres", title: "Postgres" }],
          _meta: { codex: { isOther: true, isSecret: false } },
        },
        db_note: { type: "string", title: "Additional answer or note", _meta: { codex: { questionId: "db", role: "user_note" } } },
        token: { type: "string", title: "API token", _meta: { codex: { isOther: false, isSecret: true } } },
      },
    });
    expect(fields.map((field) => [field.key, field.type, field.required, field.secret, field.companion?.key])).toEqual([
      ["db", "single", true, false, "db_note"],
      ["token", "text", true, true, undefined],
    ]);
    expect(fields[0]!.question).toBe("Which database?");
    expect(fields[0]!.heading).toBe("Storage");
  });
});
