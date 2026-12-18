/**
 * Pull requests — a project's PRs, read and reviewed through `gh`.
 *
 * A top-level destination: it opens in the main body with the sidebar still on
 * screen.
 */
import { createFileRoute } from "@tanstack/react-router";

import { PullRequestsPage } from "../components/pullRequests/PullRequestsPage";
import { TopLevelPage } from "../components/TopLevelPage";

function PullRequestsRouteView() {
  return (
    <TopLevelPage title="Pull requests">
      <PullRequestsPage />
    </TopLevelPage>
  );
}

export const Route = createFileRoute("/_chat/pull-requests")({
  component: PullRequestsRouteView,
});
