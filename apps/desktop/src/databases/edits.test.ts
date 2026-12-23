import { describe, expect, test } from "bun:test";

import { describeEdit } from "./edits.js";

const target = { schema: "shop", table: 'odd"name`', binary: ["hash"] };

describe("describeEdit", () => {
  test("quotes names and values the way each database reads them", () => {
    const edit = { kind: "update", key: { id: "1" }, values: { note: "it's \\ here", at: null } } as const;
    expect(describeEdit("postgres", target, edit)).toBe(`UPDATE "shop"."odd""name\`" SET "note" = 'it''s \\ here', "at" = NULL WHERE "id" = '1';`);
    expect(describeEdit("mysql", target, edit)).toBe("UPDATE `shop`.`odd\"name``` SET `note` = 'it''s \\\\ here', `at` = NULL WHERE `id` = '1';");
  });

  test("a row of defaults, and bytes", () => {
    expect(describeEdit("postgres", target, { kind: "insert", values: {} })).toEndWith("DEFAULT VALUES;");
    expect(describeEdit("mysql", target, { kind: "insert", values: { hash: "0x00ff" } })).toEndWith("(`hash`) VALUES (0x00ff);");
    expect(describeEdit("sqlite", target, { kind: "insert", values: { hash: "0x00ff" } })).toEndWith(`("hash") VALUES (x'00ff');`);
  });
});
