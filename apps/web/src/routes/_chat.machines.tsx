/** Connected machines: every thread on the user's other machines, to import one. */
import { createFileRoute } from "@tanstack/react-router";

import { ConnectedMachinesPage } from "../components/machines/ConnectedMachinesPage";
import { TopLevelPage } from "../components/TopLevelPage";

function ConnectedMachinesRouteView() {
  return (
    <TopLevelPage title="Connected machines">
      <ConnectedMachinesPage />
    </TopLevelPage>
  );
}

export const Route = createFileRoute("/_chat/machines")({
  component: ConnectedMachinesRouteView,
});
