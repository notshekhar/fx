/** oren's own mark — the app icon's painted "o" on cloth (branding/icon-1024.png) — for places oren speaks as itself. */
import orenMark from "../../assets/oren-mark.png";

export function OrenMark({ className }: { readonly className?: string }) {
  return <img src={orenMark} alt="" draggable={false} className={className} />;
}
