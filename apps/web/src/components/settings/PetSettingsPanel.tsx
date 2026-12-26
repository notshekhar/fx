/** Settings → Pet: the animal on the desktop, which one it is, and how it lives (pet-engine). */
import { ANIMALS, PetPainter, drawPortrait, natureOf } from "pet-engine";
import { MOST_PETS, isFull, kindsOf, toggled } from "pet-engine/desktop/choosing";
import type { PetSettings } from "pet-engine/desktop/protocol";
import { PawPrintIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { type PetSettingsState, usePetSettings } from "../../loop/pet";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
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

/** Each button shows the animal itself, painted the way it is on the desktop. Several can live there at once. */
function AnimalPicker({ settings, onChange }: { settings: PetSettings; onChange: (changes: Partial<PetSettings>) => void }) {
  const chosen = kindsOf(settings);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const painter = new PetPainter();
    row.current?.querySelectorAll("canvas").forEach((canvas, i) => drawPortrait(canvas, ANIMALS[i]!.id, painter, PORTRAIT_SIZE));
    return () => painter.dispose();
  }, []);
  return (
    <div ref={row} role="group" aria-label="Animals" className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5 pt-3 pb-2">
      {ANIMALS.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          role="checkbox"
          aria-checked={chosen.includes(id)}
          disabled={isFull(settings) && !chosen.includes(id)}
          onClick={() => onChange(toggled(settings, id))}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-xl px-1 pt-2 pb-1.5 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-40",
            chosen.includes(id) ? "bg-accent font-medium text-foreground ring-1 ring-border" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <canvas className="size-13 rounded-full bg-muted" />
          {name}
        </button>
      ))}
    </div>
  );
}

interface PetSectionProps extends Pick<PetSettingsState, "surprise" | "drawSurfaces" | "isDevBuild" | "canHear"> {
  readonly settings: PetSettings;
  readonly change: (changes: Partial<PetSettings>) => void;
}

function PetSection({ settings, change, surprise, drawSurfaces, isDevBuild, canHear }: PetSectionProps) {
  const isOff = !settings.on;
  const isBusy = settings.followsCursor || settings.inCage;
  return (
    <SettingsSection title="Pet" icon={<PawPrintIcon className="size-4" />}>
      <SettingsRow
        {...searchableSetting("pet")}
        description="A small animal that lives on the Dock and the tops of your windows. You can pick it up and throw it: it lands on its feet."
        control={<Switch aria-label="Pet" checked={settings.on} onCheckedChange={(on) => change({ on })} />}
      />
      <SettingsRow
        {...searchableSetting("pet-follows-cursor")}
        description="It runs after your mouse instead of wandering about by itself. Your mouse stays your own: click and it pats the place, scroll and it rolls up."
        control={<Switch aria-label="Follow the cursor" checked={settings.followsCursor} disabled={isOff} onCheckedChange={(followsCursor) => change({ followsCursor })} />}
      />
      <SettingsRow
        {...searchableSetting("pet-in-cage")}
        description="They run home, and a cage comes down over them. Click its lock, and they are out."
        control={<Switch aria-label="Lock them in" checked={settings.inCage} disabled={isOff} onCheckedChange={(inCage) => change({ inCage })} />}
      />
      {canHear ? (
        <SettingsRow
          {...searchableSetting("pet-hears")}
          description="They hear what your computer plays: they dance, look where it comes from, and hide from a horror film. A Mac asks you once. Nothing is recorded or sent, and never your microphone."
          control={<Switch aria-label="React to sounds" checked={settings.hears} disabled={isOff || settings.followsCursor} onCheckedChange={(hears) => change({ hears })} />}
        />
      ) : null}
      <SettingsRow
        {...searchableSetting("pet-speaks")}
        description="Now and then a soft meow, moo or roar. Never while they hear music or somebody talking."
        control={<Switch aria-label="Let them be heard" checked={settings.speaks} disabled={isOff} onCheckedChange={(speaks) => change({ speaks })} />}
      />
      <SettingsRow title="Size" description="How big it is on the screen." control={<Segmented options={SIZES} value={settings.size} onChange={(size) => change({ size })} />} />
      <SettingsRow
        title="Surprise them"
        description="A tornado, something to eat, a visit from far away: now and then something happens by itself, and this makes it happen now."
        control={<Button size="sm" variant="outline" disabled={isOff || isBusy} onClick={surprise}>Surprise</Button>}
      />
      <SettingsRow
        title="Show surfaces"
        description="Marks every edge they can stand on: the Dock, the tops of your windows and the bottom of the screen."
        control={<Switch aria-label="Show surfaces" checked={settings.showsSurfaces} disabled={isOff} onCheckedChange={(showsSurfaces) => change({ showsSurfaces })} />}
      />
      <SettingsRow
        title="Your own floors and boxes"
        description="Draw a line on the screen, and they can stand on it. Draw a box and put one in: it stays there until you take it out."
        control={<Button size="sm" variant="outline" disabled={isOff || isBusy} onClick={drawSurfaces}>Draw</Button>}
      />
      {isDevBuild ? (
        <SettingsRow
          title="Show skeleton"
          description="Draws the bones and joints that are simulated. Only an oren that runs from source has this."
          control={<Switch aria-label="Show skeleton" checked={settings.showsSkeleton} disabled={isOff} onCheckedChange={(showsSkeleton) => change({ showsSkeleton })} />}
        />
      ) : null}
      <SettingsRow {...searchableSetting("pet-animal")} description={settings.friends.length ? `They play together, and not all of them get along. ${MOST_PETS} is the most.` : `${natureOf(settings).about} Click another one to give it company.`}>
        <AnimalPicker settings={settings} onChange={change} />
      </SettingsRow>
    </SettingsSection>
  );
}

export function PetSettingsPanel() {
  const { settings, save, ...rest } = usePetSettings();
  const change = (changes: Partial<PetSettings>) => void save(changes).catch((cause: unknown) => reportSettingsError("Couldn't save the pet's settings", cause));
  return (
    <SettingsPageContainer>
      {settings ? <PetSection settings={settings} change={change} {...rest} /> : null}
      {settings === null ? <p className="px-4 py-3 text-sm text-muted-foreground">A pet needs the desktop app, on macOS, Windows, or Linux with X11.</p> : null}
    </SettingsPageContainer>
  );
}
