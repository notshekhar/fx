/**
 * Workflows (Labs in t3code): durable multi-stage runs. A top-level page like
 * Usage, since runs are something you follow and answer, not configure.
 */
import { createFileRoute } from "@tanstack/react-router";

import { TopLevelPage } from "../components/TopLevelPage";
import { WorkflowsPage } from "../components/workflows/WorkflowsPage";

function WorkflowsRouteView() {
  return (
    <TopLevelPage title="Workflows">
      <WorkflowsPage />
    </TopLevelPage>
  );
}

export const Route = createFileRoute("/_chat/workflows")({
  component: WorkflowsRouteView,
});
