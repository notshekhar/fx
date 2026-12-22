/**
 * Usage: what the agents cost, how much you use them, and each agent's plan
 * limits. Cost and activity read the daily totals oren core keeps by trigger,
 * so the page opens as fast with a year of turns as with a day's.
 */
import { CoinsIcon, FlameIcon, GaugeIcon } from "lucide-react";
import { useCallback } from "react";

import { useAgentQuota } from "../../loop/agentAccount";
import { useCostStats, useSteak } from "../../loop/usage";
import { SettingsPageContainer, SettingsSection } from "../settings/settingsLayout";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { CostByModel } from "./CostByModel";
import { CostSummary } from "./CostSummary";
import { PlanUsage } from "./PlanUsage";

const sectionIcon = "size-4 text-muted-foreground/80";

export function UsagePage() {
  const { value: stats } = useCostStats();
  const { value: grid } = useSteak();
  const { value: quotas, loading: quotaLoading } = useAgentQuota();
  const agentName = useCallback(
    (agentId: string) =>
      stats?.byAgent.find((row) => row.agent === agentId)?.name ??
      quotas.find((quota) => quota.agentId === agentId)?.name ??
      agentId,
    [stats, quotas],
  );

  return (
    <SettingsPageContainer>
      <SettingsSection icon={<CoinsIcon className={sectionIcon} />} id="cost" title="Cost">
        <CostSummary stats={stats} />
      </SettingsSection>
      <SettingsSection icon={<FlameIcon className={sectionIcon} />} id="activity" title="Activity">
        <ActivityHeatmap grid={grid} />
      </SettingsSection>
      <SettingsSection icon={<GaugeIcon className={sectionIcon} />} id="plan-usage" title="Plan usage">
        <PlanUsage loading={quotaLoading} quotas={quotas} />
      </SettingsSection>
      <CostByModel agentName={agentName} />
    </SettingsPageContainer>
  );
}
