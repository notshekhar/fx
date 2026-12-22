import { resolveServerBackgroundActivitySettings } from "@loop/shared/backgroundActivitySettings";
import * as Duration from "effect/Duration";
import { cn } from "~/lib/utils";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../../ui/number-field";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Switch } from "../../ui/switch";
import { backgroundActivitySharedPolicySettings } from "../SettingsPanels.logic";
import {
  BACKGROUND_ACTIVITY_PROFILE_LABELS,
  backgroundActivityOverrideSettings,
  resetBackgroundActivitySettings,
} from "./backgroundActivity";

const PROVIDER_HEALTH_INTERVAL_STEP_SECONDS = 30;
const BACKGROUND_ACTIVITY_BOOLEAN_OVERRIDES: ReadonlyArray<{
  readonly key:
    | "pauseWhenHostLocked"
    | "pauseWhenHostLowPower"
    | "pauseWhenClientLowPower"
    | "pauseWhenOnBattery";
  readonly label: string;
}> = [
  { key: "pauseWhenHostLocked", label: "Pause when host is locked" },
  { key: "pauseWhenHostLowPower", label: "Pause on host low power" },
  { key: "pauseWhenClientLowPower", label: "Pause on client low power" },
  { key: "pauseWhenOnBattery", label: "Pause on battery" },
];

function durationToSeconds(duration: Duration.Duration): number {
  return Math.round(Duration.toMillis(duration) / 1_000);
}

function normalizeIntervalSeconds(value: number | null, minimum = 0): number {
  if (value === null || !Number.isFinite(value)) {
    return minimum;
  }
  return Math.max(minimum, Math.round(value));
}

type BackgroundActivityOverrides = Parameters<typeof backgroundActivityOverrideSettings>[2];

function useBackgroundActivity() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const resolved = resolveServerBackgroundActivitySettings(settings);
  return {
    settings,
    updateSettings,
    resolved,
    override: (overrides: BackgroundActivityOverrides) =>
      updateSettings(
        backgroundActivityOverrideSettings(settings.backgroundActivity, resolved, overrides),
      ),
  };
}

function SharedPolicyField() {
  const { settings, updateSettings, resolved } = useBackgroundActivity();
  const activeProfile = resolved.profile;
  return (
    <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="text-sm font-medium">Shared policy</div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Controls whether background work may run after a subscribed interval fires.
        </p>
      </div>
      <Select
        value={activeProfile}
        onValueChange={(value) => {
          if (
            value === "balanced" ||
            value === "performance" ||
            value === "battery-saver"
          ) {
            updateSettings({
              backgroundActivity: backgroundActivitySharedPolicySettings(settings, value),
            });
          }
        }}
      >
        <SelectTrigger className="w-full sm:w-40" aria-label="Shared background policy">
          <SelectValue>{BACKGROUND_ACTIVITY_PROFILE_LABELS[activeProfile]}</SelectValue>
        </SelectTrigger>
        <SelectPopup align="end" alignItemWithTrigger={false}>
          <SelectItem hideIndicator value="balanced">
            {BACKGROUND_ACTIVITY_PROFILE_LABELS.balanced}
          </SelectItem>
          <SelectItem hideIndicator value="performance">
            {BACKGROUND_ACTIVITY_PROFILE_LABELS.performance}
          </SelectItem>
          <SelectItem hideIndicator value="battery-saver">
            {BACKGROUND_ACTIVITY_PROFILE_LABELS["battery-saver"]}
          </SelectItem>
        </SelectPopup>
      </Select>
    </div>
  );
}

function IntervalField({
  title,
  description,
  name,
  seconds,
  min = 0,
  step,
  className,
  onChange,
}: {
  readonly title: string;
  readonly description: string;
  /** How the interval reads mid-sentence, for the control's labels. */
  readonly name: string;
  readonly seconds: number;
  readonly min?: number;
  readonly step: number;
  readonly className?: string;
  readonly onChange: (interval: Duration.Duration) => void;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        className,
        "px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="text-sm font-medium">{title}</div>
        <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <NumberField
          value={seconds}
          min={min}
          step={step}
          size="sm"
          className="w-32"
          onValueChange={(value) =>
            onChange(Duration.seconds(normalizeIntervalSeconds(value, min)))
          }
        >
          <NumberFieldGroup>
            <NumberFieldDecrement aria-label={`Decrease ${name}`} />
            <NumberFieldInput
              aria-label={`${name.charAt(0).toUpperCase()}${name.slice(1)} in seconds`}
            />
            <NumberFieldIncrement aria-label={`Increase ${name}`} />
          </NumberFieldGroup>
        </NumberField>
        <span className="text-xs text-muted-foreground">seconds</span>
      </div>
    </div>
  );
}

function IntervalFields() {
  const { resolved, override } = useBackgroundActivity();
  return (
    <>
      <IntervalField
        title="Git fetch interval"
        description="Refresh remote branch status in the background."
        name="Git fetch interval"
        className="border-b"
        seconds={durationToSeconds(resolved.automaticGitFetchInterval)}
        step={5}
        onChange={(automaticGitFetchInterval) => override({ automaticGitFetchInterval })}
      />
      <IntervalField
        title="Provider health interval"
        description="Refresh provider availability, versions, auth state, and model metadata."
        name="provider health interval"
        seconds={durationToSeconds(resolved.providerHealthRefreshInterval)}
        step={PROVIDER_HEALTH_INTERVAL_STEP_SECONDS}
        onChange={(providerHealthRefreshInterval) => override({ providerHealthRefreshInterval })}
      />
      <IntervalField
        title="Host power monitor"
        description="Poll host power state while clients are active."
        name="active host power interval"
        className="border-t"
        seconds={durationToSeconds(resolved.hostPowerMonitorActiveInterval)}
        min={5}
        step={5}
        onChange={(hostPowerMonitorActiveInterval) => override({ hostPowerMonitorActiveInterval })}
      />
      <IntervalField
        title="Idle host monitor"
        description="Poll host power state when no foreground client is active."
        name="idle host power interval"
        className="border-t"
        seconds={durationToSeconds(resolved.hostPowerMonitorIdleInterval)}
        min={5}
        step={30}
        onChange={(hostPowerMonitorIdleInterval) => override({ hostPowerMonitorIdleInterval })}
      />
    </>
  );
}

function PauseFields() {
  const { resolved, override } = useBackgroundActivity();
  return (
    <div className="grid gap-0 border-t sm:grid-cols-2">
      {BACKGROUND_ACTIVITY_BOOLEAN_OVERRIDES.map(({ key, label }) => (
        <label
          key={key}
          className="flex items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0 sm:border-r sm:even:border-r-0"
        >
          <span className="text-sm font-medium">{label}</span>
          <Switch
            checked={resolved[key]}
            onCheckedChange={(checked) => override({ [key]: Boolean(checked) })}
            aria-label={label}
          />
        </label>
      ))}
    </div>
  );
}

export function BackgroundActivityAdvancedDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const updateSettings = useUpdatePrimarySettings();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Background Activity</DialogTitle>
          <DialogDescription>
            Tune the shared power policy and the background intervals that feed it.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-0 px-6 pb-5">
          <div className="overflow-hidden rounded-xl border bg-card text-card-foreground">
            <SharedPolicyField />
            <IntervalFields />
            <PauseFields />
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => updateSettings(resetBackgroundActivitySettings())}
          >
            Reset all
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
