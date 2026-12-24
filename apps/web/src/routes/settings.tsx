import { RotateCcwIcon } from "lucide-react";
import {
  Outlet,
  createFileRoute,
  redirect,
  useLocation,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { useSettingsRestore } from "../components/settings/SettingsPanels";
import { MachineView } from "../components/machines/MachineView";
import { useLeaveSettings, useNoteSettingsOpened } from "../components/settings/leaveSettings";
import { type SettingsPath, THIS_COMPUTER_SETTINGS } from "../components/settings/settingsSearch";
import { Button } from "../components/ui/button";
import { PageTitleBar } from "../components/PageTitleBar";
import { SidebarInset } from "../components/ui/sidebar";

function RestoreDefaultsButton({ onRestored }: { onRestored: () => void }) {
  const { changedSettingLabels, restoreDefaults } = useSettingsRestore(onRestored);

  return (
    <Button
      size="xs"
      variant="ghost"
      disabled={changedSettingLabels.length === 0}
      onClick={() => void restoreDefaults()}
    >
      <RotateCcwIcon className="mx-1 size-3.5" />
      Restore defaults
    </Button>
  );
}

/** General is partly this computer's too, and sorts that out itself. */
function SettingsSection({ pathname }: { pathname: string }) {
  if (pathname === "/settings/general" || THIS_COMPUTER_SETTINGS.has(pathname as SettingsPath)) return <Outlet />;
  return (
    <MachineView>
      <Outlet />
    </MachineView>
  );
}

function SettingsContentLayout() {
  const location = useLocation();
  const leaveSettings = useLeaveSettings();
  useNoteSettingsOpened();
  const [restoreSignal, setRestoreSignal] = useState(0);
  const showRestoreDefaults = location.pathname === "/settings/general";
  const handleRestored = () => setRestoreSignal((value) => value + 1);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();

        const activeElement = document.activeElement;
        if (activeElement instanceof HTMLElement) {
          activeElement.blur();
        }

        leaveSettings();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [leaveSettings]);

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground isolate">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
        <PageTitleBar
          title="Settings"
          actions={showRestoreDefaults ? <RestoreDefaultsButton onRestored={handleRestored} /> : null}
        />

        <div key={restoreSignal} className="min-h-0 flex flex-1 flex-col">
          <SettingsSection pathname={location.pathname} />
        </div>
      </div>
    </SidebarInset>
  );
}

function SettingsRouteLayout() {
  return <SettingsContentLayout />;
}

export const Route = createFileRoute("/settings")({
  beforeLoad: async ({ location }) => {
    if (location.pathname === "/settings") {
      throw redirect({ to: "/settings/general", replace: true });
    }
  },
  component: SettingsRouteLayout,
});
