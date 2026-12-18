/**
 * Usage — what the agents cost and how much you use them: loop's `/cost` and
 * `/steak`, plus each agent's plan limits.
 *
 * A top-level destination rather than a settings page, as in loop: usage is
 * something you check, not something you configure.
 */
import { createFileRoute } from "@tanstack/react-router";

import { TopLevelPage } from "../components/TopLevelPage";
import { UsagePage } from "../components/usage/UsagePage";

function UsageRouteView() {
  return (
    <TopLevelPage title="Usage">
      <UsagePage />
    </TopLevelPage>
  );
}

export const Route = createFileRoute("/_chat/usage")({
  component: UsageRouteView,
});
