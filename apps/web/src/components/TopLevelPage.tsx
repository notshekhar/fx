/**
 * The frame of a top-level destination (Pull requests, Usage): it opens in
 * the main body with the sidebar still on screen, under the title bar every
 * page shares. It shows the machine oren is on.
 */
import type { ReactNode } from "react";

import { MachineView } from "./machines/MachineView";
import { PageTitleBar } from "./PageTitleBar";
import { SidebarInset } from "./ui/sidebar";

export function TopLevelPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground isolate">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
        <PageTitleBar title={title} />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <MachineView>{children}</MachineView>
        </div>
      </div>
    </SidebarInset>
  );
}
