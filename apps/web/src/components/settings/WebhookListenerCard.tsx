/**
 * The webhook listener: off until switched on, on 127.0.0.1 only, at a port
 * you choose. Webhook tasks and workflows get URLs only while it runs.
 */
import { useEffect, useState } from "react";

import { scheduledTaskActions, type WebhookListener } from "../../loop/automation";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { reportSettingsError } from "./settingsErrors";
import { SettingsRow } from "./settingsLayout";

export function WebhookListenerCard({ listener }: { listener: WebhookListener }) {
  const [port, setPort] = useState(String(listener.port));
  useEffect(() => setPort(String(listener.port)), [listener.port]);

  const apply = async (settings: { enabled?: boolean; port?: number }) => {
    try {
      await scheduledTaskActions.setWebhooks(settings);
    } catch (cause) {
      reportSettingsError("Couldn't change the webhook listener", cause);
      setPort(String(listener.port));
    }
  };
  const commitPort = () => {
    const next = Number(port);
    if (next !== listener.port) void apply({ port: next });
  };

  const status = listener.error
    ? `Not listening: ${listener.error}`
    : listener.running
      ? `Listening on http://${listener.host}:${listener.port}`
      : "Off. Webhook tasks don't run until it is on.";
  return (
    <SettingsRow
      title="Webhook listener"
      description="Accepts webhook requests from the machine it runs on only (127.0.0.1). To reach it from another, put your own tunnel or proxy in front of it."
      status={<span className={listener.error ? "text-destructive" : undefined}>{status}</span>}
      control={
        <div className="flex items-center gap-2">
          <Input
            aria-label="Webhook port"
            className="w-24 font-mono"
            inputMode="numeric"
            size="sm"
            value={port}
            onBlur={commitPort}
            onChange={(event) => setPort(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitPort();
            }}
          />
          <Switch
            aria-label="Listen for webhooks"
            checked={listener.enabled}
            onCheckedChange={(checked) => void apply({ enabled: Boolean(checked) })}
          />
        </div>
      }
    />
  );
}
