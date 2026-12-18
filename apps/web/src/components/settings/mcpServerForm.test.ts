import { describe, expect, it } from "vite-plus/test";

import type { McpServer } from "../../loop/mcp";
import {
  EMPTY_MCP_FORM,
  formatArgs,
  formFromServer,
  inputFromForm,
  keepsSavedValue,
  newPair,
  parseArgs,
  validateMcpForm,
  type McpServerForm,
} from "./mcpServerForm";

describe("parseArgs", () => {
  it("splits on spaces and new lines", () => {
    expect(parseArgs("-y  @scope/server\n/tmp\n")).toEqual(["-y", "@scope/server", "/tmp"]);
  });

  it("keeps a quoted argument with spaces whole", () => {
    expect(parseArgs(`--root "/Users/me/My Files" --name 'a b'`)).toEqual([
      "--root",
      "/Users/me/My Files",
      "--name",
      "a b",
    ]);
  });

  it("keeps an empty quoted argument and escaped quotes", () => {
    expect(parseArgs(`"" "say \\"hi\\"" it\\'s`)).toEqual(["", 'say "hi"', "it's"]);
  });

  it("reads nothing from blank text", () => {
    expect(parseArgs("  \n ")).toEqual([]);
  });
});

describe("formatArgs", () => {
  it("round-trips through parseArgs", () => {
    const args = ["-y", "@scope/server", "/Users/me/My Files", "", 'say "hi"', "back\\slash", "it's"];
    expect(parseArgs(formatArgs(args))).toEqual(args);
  });

  it("leaves plain arguments unquoted", () => {
    expect(formatArgs(["-y", "server", "/tmp"])).toBe("-y server /tmp");
  });
});

const stdioServer: McpServer = {
  id: "1",
  name: "files",
  transport: "stdio",
  enabled: false,
  updatedAt: 0,
  command: "npx",
  args: ["-y", "server", "/My Files"],
  env: [{ name: "TOKEN", value: "" }],
};

describe("formFromServer / inputFromForm", () => {
  it("fills the form from a saved server and gives back the same config", () => {
    const form = formFromServer(stdioServer);
    expect(form.args).toBe('-y server "/My Files"');
    expect(keepsSavedValue(form.env[0]!)).toBe(true);
    expect(inputFromForm(form)).toEqual({
      name: "files",
      transport: "stdio",
      command: "npx",
      args: ["-y", "server", "/My Files"],
      env: [{ name: "TOKEN", value: "" }],
    });
  });

  it("drops rows without a name and trims names", () => {
    const form: McpServerForm = {
      ...EMPTY_MCP_FORM,
      name: " remote ",
      transport: "http",
      url: " https://example.com/mcp ",
      headers: [
        { ...newPair(), name: " Authorization ", value: "Bearer x" },
        { ...newPair(), name: "", value: "stray" },
      ],
    };
    expect(inputFromForm(form)).toEqual({
      name: "remote",
      transport: "http",
      url: "https://example.com/mcp",
      headers: [{ name: "Authorization", value: "Bearer x" }],
    });
  });

  it("stops treating a blank value as unchanged once the row is renamed", () => {
    const pair = formFromServer(stdioServer).env[0]!;
    expect(keepsSavedValue({ ...pair, name: "OTHER" })).toBe(false);
  });
});

describe("validateMcpForm", () => {
  const stdio = { ...EMPTY_MCP_FORM, name: "files", command: "npx" };

  it("accepts a complete form", () => {
    expect(validateMcpForm(stdio, [])).toBeNull();
    expect(validateMcpForm({ ...stdio, transport: "sse", url: "http://localhost:3000/sse" }, [])).toBeNull();
  });

  it("refuses names core would refuse", () => {
    expect(validateMcpForm({ ...stdio, name: "" }, [])).toMatch(/name/);
    expect(validateMcpForm({ ...stdio, name: "my server" }, [])).toMatch(/letters, digits/);
    expect(validateMcpForm({ ...stdio, name: "fx" }, [])).toMatch(/fx's own/);
    expect(validateMcpForm(stdio, ["files"])).toMatch(/already/);
  });

  it("needs a command or a URL", () => {
    expect(validateMcpForm({ ...stdio, command: " " }, [])).toMatch(/command/);
    expect(validateMcpForm({ ...stdio, transport: "http", url: "example.com" }, [])).toMatch(/http/);
  });

  it("refuses a variable set twice", () => {
    const env = [
      { ...newPair(), name: "TOKEN", value: "a" },
      { ...newPair(), name: "TOKEN", value: "b" },
    ];
    expect(validateMcpForm({ ...stdio, env }, [])).toMatch(/TOKEN/);
  });
});
