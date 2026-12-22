import { use } from "react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { formatChatTimestampTooltip, formatShortTimestamp } from "../../../timestampFormat";
import { TimelineRowCtx } from "./rowContext";

export function MessageTime({ at }: { at: string }) {
  const ctx = use(TimelineRowCtx);
  return (
    <Tooltip>
      <TooltipTrigger render={<p className="ps-1.5 text-muted-foreground text-xs tabular-nums" />}>
        {formatShortTimestamp(at, ctx.timestampFormat)}
      </TooltipTrigger>
      <TooltipPopup>{formatChatTimestampTooltip(at, ctx.timestampFormat)}</TooltipPopup>
    </Tooltip>
  );
}
