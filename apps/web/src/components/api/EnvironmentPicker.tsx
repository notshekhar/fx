/** Which of a collection's environments its requests use. */
import type { Collection } from "@oren/api-client";
import { ChevronDownIcon, LayersIcon } from "lucide-react";

import { collectionsApi } from "~/api/client";
import { openCollectionVariables } from "~/api/openVariables";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../ui/menu";
import { attempt, useApiPanel } from "./panelContext";

const NONE = "";

export function EnvironmentPicker({ collection }: { collection: Collection }) {
  const { workspace, reload, openDialog } = useApiPanel();
  const { root, environments, environment } = collection;
  const chosen = environments.find(({ name }) => name === environment);
  const choose = (name: string) =>
    attempt("change the environment", async () => {
      await collectionsApi.chooseEnvironment(root, name === NONE ? null : name);
      await reload();
    });
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label="Environment" className={cn("max-w-32 shrink-0 font-normal", chosen ? "text-foreground" : "text-muted-foreground")} size="xs" variant="ghost" />}
      >
        <LayersIcon />
        <span className="truncate">{chosen?.name ?? "No environment"}</span>
        <ChevronDownIcon className="size-3 opacity-60" />
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-44">
        <MenuRadioGroup value={chosen?.name ?? NONE} onValueChange={(name: string) => void choose(name)}>
          <MenuRadioItem value={NONE}>No environment</MenuRadioItem>
          {environments.map(({ name, path }) => (
            <MenuRadioItem key={path} value={name}>
              {name}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        {chosen ? <MenuItem onClick={() => workspace.open({ kind: "environment", root, path: chosen.path }, true)}>Edit {chosen.name}</MenuItem> : null}
        <MenuItem onClick={() => openCollectionVariables(workspace, root)}>Collection variables</MenuItem>
        <MenuItem onClick={() => openDialog({ kind: "environment", root })}>New environment…</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
