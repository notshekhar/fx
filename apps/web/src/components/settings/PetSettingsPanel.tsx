/** Settings → Pet: the animal on the desktop, which one it is, and how it lives (apps/desktop/src/pet). */
import { PawPrintIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { usePetSettings } from "../../loop/pet";
import type { PetSettings } from "../../loop/transport";
import { cn } from "../../lib/utils";
import { PetPainter } from "../../pet/draw/painter";
import { drawPortrait } from "../../pet/draw/portrait";
import { ANIMALS } from "../../pet/engine/animals";
import { natureOf } from "../../pet/engine/nature";
import { Segmented } from "../ui/segmented";
import { Switch } from "../ui/switch";
import { reportSettingsError } from "./settingsErrors";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

const SIZES = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
] as const;

/** In CSS pixels. */
const PORTRAIT_SIZE = 52;

/** Each button shows the animal itself, painted the way it is on the desktop. */
function AnimalPicker({ kind, onPick }: { kind: PetSettings["kind"]; onPick: (kind: PetSettings["kind"]) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const painter = new PetPainter();
    row.current?.querySelectorAll("canvas").forEach((canvas, i) => drawPortrait(canvas, ANIMALS[i]!.id, painter, PORTRAIT_SIZE));
    return () => painter.dispose();
  }, []);
  return (
    <div ref={row} role="radiogroup" aria-label="Animal" className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5 pt-3 pb-2">
      {ANIMALS.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === kind}
          onClick={() => onPick(id)}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-xl px-1 pt-2 pb-1.5 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
            id === kind ? "bg-accent font-medium text-foreground ring-1 ring-border" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <canvas className="size-13 rounded-full bg-muted" />
          {name}
        </button>
      ))}
    </div>
  );
}

function PetSection({ settings, change, isDevBuild }: { settings: PetSettings; change: (changes: Partial<PetSettings>) => void; isDevBuild: boolean }) {
  const isOff = !settings.on;
  return (
    <SettingsSection title="Pet" icon={<PawPrintIcon className="size-4" />}>
      <SettingsRow
        {...searchableSetting("pet")}
        description="A small animal with a ball of wool. It lives on the Dock and the tops of your windows. You can pick it up and throw it: it lands on its feet."
        control={<Switch aria-label="Pet" checked={settings.on} onCheckedChange={(on) => change({ on })} />}
      />
      <SettingsRow
        {...searchableSetting("pet-follows-cursor")}
        description="It runs after your mouse instead of wandering about by itself. Your mouse stays your own: click and it pats the place, scroll and it rolls up."
        control={<Switch aria-label="Follow the cursor" checked={settings.followsCursor} disabled={isOff} onCheckedChange={(followsCursor) => change({ followsCursor })} />}
      />
      <SettingsRow title="Size" description="How big it is on the screen." control={<Segmented options={SIZES} value={settings.size} onChange={(size) => change({ size })} />} />
      {isDevBuild ? (
        <SettingsRow
          title="Show skeleton"
          description="Draws the bones and joints that are simulated. Only an oren that runs from source has this."
          control={<Switch aria-label="Show skeleton" checked={settings.showsSkeleton} disabled={isOff} onCheckedChange={(showsSkeleton) => change({ showsSkeleton })} />}
        />
      ) : null}
      <SettingsRow {...searchableSetting("pet-animal")} description={natureOf(settings).about}>
        <AnimalPicker kind={settings.kind} onPick={(kind) => change({ kind })} />
      </SettingsRow>
    </SettingsSection>
  );
}

export function PetSettingsPanel() {
  const { settings, save, isDevBuild } = usePetSettings();
  const change = (changes: Partial<PetSettings>) => void save(changes).catch((cause: unknown) => reportSettingsError("Couldn't save the pet's settings", cause));
  return (
    <SettingsPageContainer>
      {settings ? <PetSection settings={settings} change={change} isDevBuild={isDevBuild} /> : null}
      {settings === null ? <p className="px-4 py-3 text-sm text-muted-foreground">A pet needs the desktop app, on macOS, Windows, or Linux with X11.</p> : null}
    </SettingsPageContainer>
  );
}
