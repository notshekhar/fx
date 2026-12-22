import { INTERFACE_SCALES, setInterfaceScale, useInterfaceScale } from "~/lib/zoom";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

function interfaceSizeLabel(scale: number): string {
  return scale === 1 ? "Default" : `${Math.round(scale * 100)}%`;
}

/** The size of everything but the canvas, which ⌘+ / ⌘− zoom on their own. */
export function InterfaceSizeSetting() {
  const scale = useInterfaceScale();
  return (
    <SettingsRow
      {...searchableSetting("interface-size")}
      description="Sidebar, title bar and footer. ⌘+ and ⌘− zoom only the conversation."
      resetAction={
        scale !== 1 ? (
          <SettingResetButton label="interface size" onClick={() => setInterfaceScale(1)} />
        ) : null
      }
      control={
        <Select
          value={String(scale)}
          onValueChange={(value) => {
            const next = INTERFACE_SCALES.find((option) => String(option) === value);
            if (next !== undefined) setInterfaceScale(next);
          }}
        >
          <SelectTrigger aria-label="Interface size" className="w-full sm:w-44">
            <SelectValue>{interfaceSizeLabel(scale)}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {INTERFACE_SCALES.map((option) => (
              <SelectItem hideIndicator key={option} value={String(option)}>
                {interfaceSizeLabel(option)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
