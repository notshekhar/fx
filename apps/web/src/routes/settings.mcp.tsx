import { createFileRoute } from "@tanstack/react-router";

import { McpSettingsPanel } from "../components/settings/McpSettingsPanel";

export const Route = createFileRoute("/settings/mcp")({
  component: McpSettingsPanel,
});
