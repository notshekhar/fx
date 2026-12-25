import { OrbitIcon } from "lucide-react";

import { loopOnboarding } from "../../loop/transport";
import { Button } from "../ui/button";
import { SettingsRow, SettingsSection } from "./settingsLayout";

/** The first launch, to play again while working on it: only an oren that runs from source has this. */
export function StorySection() {
  const replay = loopOnboarding()?.replay;
  if (!replay) return null;
  return (
    <SettingsSection icon={<OrbitIcon className="size-4" />} title="Oren">
      <SettingsRow
        title="The story of Oren"
        description="Play your first launch again from the start: the planet, setting up, and into oren. With sound."
        control={
          <Button size="xs" variant="outline" onClick={() => void replay()}>
            Play
          </Button>
        }
      />
    </SettingsSection>
  );
}
