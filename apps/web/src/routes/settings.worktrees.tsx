import { createFileRoute } from "@tanstack/react-router";

import { WorktreeSettingsPanel } from "../components/settings/WorktreeSettingsPanel";

export const Route = createFileRoute("/settings/worktrees")({
  component: WorktreeSettingsPanel,
});
