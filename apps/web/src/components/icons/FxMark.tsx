/** fx's own mark — the app icon's blue squircle and white "fx" (branding/fx-mark.svg), for places fx speaks as itself. */
import type { SVGProps } from "react";

export function FxMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="100 100 824 824" aria-hidden="true" {...props}>
      <defs>
        <linearGradient id="fx-mark-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5E90FF" />
          <stop offset="1" stopColor="#2A55E0" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#fx-mark-bg)" />
      <g fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeLinejoin="round" strokeWidth="66">
        <path d="M424 712 L424 420 Q424 326 518 326 L548 326" />
        <path d="M336 486 L540 486 L700 712 M700 486 L540 712" />
      </g>
    </svg>
  );
}
