import type { SidebarProjectGroupingMode } from "@loop/contracts";
import { deriveProjectGroupingOverrideKey } from "../../logicalProject";
import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import type { ProjectSettingsActions } from "./useProjectSettings";

const PROJECT_GROUPING_MODE_LABELS: Record<SidebarProjectGroupingMode, string> = {
  repository: "Group by repository",
  repository_path: "Group by repository path",
  separate: "Keep separate",
};

/** How one entry is grouped with the others, or that it follows the global setting. */
export function GroupingRuleSelect({
  member,
  onGroupingChange,
  projectGroupingSettings,
}: Omit<ProjectSettingsActions, "onRename"> & { member: SidebarProjectGroupMember }) {
  const selection =
    projectGroupingSettings.sidebarProjectGroupingOverrides?.[
      deriveProjectGroupingOverrideKey(member)
    ] ?? "inherit";
  return (
    <label className="grid min-w-0 gap-1.5">
      <span className="font-medium text-foreground">Grouping rule</span>
      <Select
        value={selection}
        onValueChange={(value) => {
          if (
            value === "inherit" ||
            value === "repository" ||
            value === "repository_path" ||
            value === "separate"
          ) {
            onGroupingChange(member, value);
          }
        }}
      >
        <SelectTrigger
          className="w-full sm:min-h-7.5"
          aria-label={`Grouping rule for ${member.environmentLabel ?? "current environment"}`}
        >
          <SelectValue>
            {selection === "inherit"
              ? `Default (${PROJECT_GROUPING_MODE_LABELS[projectGroupingSettings.sidebarProjectGroupingMode]})`
              : PROJECT_GROUPING_MODE_LABELS[selection]}
          </SelectValue>
        </SelectTrigger>
        <SelectPopup align="start" alignItemWithTrigger={false}>
          <SelectItem hideIndicator value="inherit">
            Use global default
          </SelectItem>
          <SelectItem hideIndicator value="repository">
            {PROJECT_GROUPING_MODE_LABELS.repository}
          </SelectItem>
          <SelectItem hideIndicator value="repository_path">
            {PROJECT_GROUPING_MODE_LABELS.repository_path}
          </SelectItem>
          <SelectItem hideIndicator value="separate">
            {PROJECT_GROUPING_MODE_LABELS.separate}
          </SelectItem>
        </SelectPopup>
      </Select>
    </label>
  );
}
