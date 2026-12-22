/**
 * Settings → Machines: turning on the built-in Tailscale, adding the machines
 * this one can run threads on, and letting them run threads here.
 */
import { LaptopMinimalIcon, ServerIcon } from "lucide-react";

import { machineActions, useMachinesStatus, type Machine, type MachinesStatus } from "../../loop/machines";
import { readLocalApi } from "../../localApi";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { reportSettingsError } from "../settings/settingsErrors";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { AddMachine } from "./AddMachine";
import { MachineDot } from "./MachineDot";
import { SharingSettings } from "./SharingSettings";

const STATE_TEXT = {
  online: "Online",
  connecting: "Connecting…",
  offline: "Offline",
  refused: "No longer lets this machine in. Add it again below.",
  outdated: "Runs another version of oren. Update oren on both machines.",
} as const satisfies Record<Machine["state"], string>;

const run = (title: string, action: () => Promise<unknown>) =>
  void action().catch((cause: unknown) => reportSettingsError(title, cause));

function TailscaleRow({ status }: { status: MachinesStatus }) {
  const { state, authUrl, account, error } = status.tailscale;
  return (
    <SettingsRow
      title="Tailscale"
      description="Links your machines privately, wherever they are. It's built in, so there is nothing to install. Sign in to the same account on each one."
      status={state === "failed" ? <span className="text-destructive">{error}</span> : state === "running" && account ? `Signed in as ${account}` : null}
      control={
        <>
          {state === "starting" ? <Spinner className="size-3.5 text-muted-foreground" /> : null}
          {state === "needs-login" && authUrl ? (
            <Button size="xs" onClick={() => void readLocalApi()?.shell.openExternal(authUrl)}>
              Sign in
            </Button>
          ) : null}
          {state === "running" ? (
            <Button size="xs" variant="ghost" onClick={() => run("Couldn't sign out", machineActions.signOut)}>
              Sign out
            </Button>
          ) : null}
          <Switch
            aria-label="Tailscale"
            checked={state !== "off"}
            onCheckedChange={(on) => run("Couldn't change Tailscale", () => machineActions.setTailscale(Boolean(on)))}
          />
        </>
      }
    />
  );
}

function MachineRow({ machine }: { machine: Machine }) {
  const remove = async () => {
    const sure = await readLocalApi()?.dialogs.confirm(
      `Remove ${machine.name}?\nIts threads leave this machine's sidebar. They stay on ${machine.name}.`,
    );
    if (sure) await machineActions.remove(machine.id);
  };
  return (
    <SettingsRow
      title={
        <span className="flex items-center gap-2">
          <ServerIcon className="size-4 text-muted-foreground" />
          {machine.name}
          <MachineDot online={machine.state === "online"} />
        </span>
      }
      description={STATE_TEXT[machine.state]}
      control={
        <Button size="xs" variant="ghost" onClick={() => run("Couldn't remove it", remove)}>
          Remove
        </Button>
      }
    />
  );
}

export function MachinesSettingsPanel() {
  const status = useMachinesStatus();
  if (!status) {
    return (
      <SettingsPageContainer>
        <SettingsSection title="Machines">
          <p className="px-3 text-[13px] text-muted-foreground sm:px-4">Other machines can be used from the oren desktop app.</p>
        </SettingsSection>
      </SettingsPageContainer>
    );
  }
  const connected = status.tailscale.state === "running";
  return (
    <SettingsPageContainer>
      <SettingsSection id="machines" title="Machines" icon={<LaptopMinimalIcon className="size-4" />}>
        <TailscaleRow status={status} />
        {status.machines.map((machine) => (
          <MachineRow key={machine.id} machine={machine} />
        ))}
        {connected ? <AddMachine lockedOut={status.machines.filter(({ state }) => state === "refused").map(({ host }) => host)} /> : null}
      </SettingsSection>
      {connected ? <SharingSettings status={status} /> : null}
    </SettingsPageContainer>
  );
}
