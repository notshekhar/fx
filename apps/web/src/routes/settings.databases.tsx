import { createFileRoute } from "@tanstack/react-router";

import { DatabasesSettingsPanel } from "../components/settings/DatabasesSettingsPanel";

export const Route = createFileRoute("/settings/databases")({
  component: DatabasesSettingsPanel,
});
