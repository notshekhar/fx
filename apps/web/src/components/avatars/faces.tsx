/**
 * oren's profile faces: small hand-drawn-style portraits in black ink on a
 * paper-coloured sticker, so they read on light and dark canvases alike.
 * Original drawings, built from a few shared parts (head, ears, eyes, mouth,
 * hair) so each face stays a handful of strokes and survives being drawn at
 * 20px beside a message.
 */
import { useId, type ReactNode } from "react";

const INK = "#141414";
const PAPER = "#f3f1ec";
const SKIN = "#ffffff";

export type FaceId =
  | "classic"
  | "specs"
  | "messy"
  | "bun"
  | "long"
  | "curly"
  | "beard"
  | "cap"
  | "bob"
  | "sleepy"
  | "mohawk"
  | "pigtails";

/** The setting's value for a picture of the person's own (`profileImage`). */
export const CUSTOM_AVATAR = "custom";

interface FaceParts {
  readonly label: string;
  /** Shaded skin (halftone) instead of white. */
  readonly shaded?: boolean;
  /** Drawn behind the head: long hair, a bun, pigtails. */
  readonly back?: (shade: string) => ReactNode;
  /** Drawn over the head: the hair or hat on top. */
  readonly hair: (shade: string) => ReactNode;
  readonly eyes: "dots" | "glasses" | "closed" | "wink" | "lashes";
  readonly mouth: "smile" | "grin" | "o" | "flat" | "tongue" | "smirk";
  readonly beard?: boolean;
  readonly freckles?: boolean;
}

const stroke = { stroke: INK, strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Eyes({ kind }: { kind: FaceParts["eyes"] }) {
  switch (kind) {
    case "glasses":
      return (
        <g {...stroke} fill="none" strokeWidth={2}>
          <rect x="20" y="33" width="10" height="8" rx="3" />
          <rect x="34" y="33" width="10" height="8" rx="3" />
          <path d="M30 36.5h4" />
          <circle cx="25" cy="37" r="1.4" fill={INK} stroke="none" />
          <circle cx="39" cy="37" r="1.4" fill={INK} stroke="none" />
        </g>
      );
    case "closed":
      return (
        <g {...stroke} fill="none" strokeWidth={2}>
          <path d="M22 37q3 2.6 6 0" />
          <path d="M36 37q3 2.6 6 0" />
        </g>
      );
    case "wink":
      return (
        <g {...stroke} fill="none" strokeWidth={2}>
          <circle cx="25" cy="37" r="1.6" fill={INK} stroke="none" />
          <path d="M36 37.5q3 -2.4 6 0" />
        </g>
      );
    case "lashes":
      return (
        <g {...stroke} fill="none" strokeWidth={1.6}>
          <circle cx="25" cy="37.5" r="1.7" fill={INK} stroke="none" />
          <circle cx="39" cy="37.5" r="1.7" fill={INK} stroke="none" />
          <path d="M22.5 34.5l-1.5-1.5M42 34.5l1.5-1.5" />
        </g>
      );
    default:
      return (
        <g fill={INK}>
          <circle cx="25" cy="37.5" r="1.8" />
          <circle cx="39" cy="37.5" r="1.8" />
        </g>
      );
  }
}

function Mouth({ kind }: { kind: FaceParts["mouth"] }) {
  switch (kind) {
    case "grin":
      return <path d="M26 45q6 6 12 0z" fill={INK} {...stroke} strokeWidth={1.8} />;
    case "o":
      return <ellipse cx="32" cy="46.5" rx="2" ry="2.4" fill={INK} />;
    case "flat":
      return <path d="M28.5 46h7" {...stroke} strokeWidth={2} fill="none" />;
    case "tongue":
      return (
        <g {...stroke} strokeWidth={1.8}>
          <path d="M27 45q5 3.6 10 0" fill="none" />
          <path d="M30.5 46.6q1.5 3 3 0" fill="#e86a6a" />
        </g>
      );
    case "smirk":
      return <path d="M28 46.5q4 1.5 8 -1.5" {...stroke} strokeWidth={2} fill="none" />;
    default:
      return <path d="M27 45q5 4 10 0" {...stroke} strokeWidth={2} fill="none" />;
  }
}

const FACES: Record<FaceId, FaceParts> = {
  classic: {
    label: "Classic",
    hair: () => <path d="M17 33q-1-16 15-17q16 1 15 17q-4-7-12-8q-3 4-10 4q-6 0-8 4z" fill={INK} {...stroke} />,
    eyes: "dots",
    mouth: "smile",
  },
  specs: {
    label: "Specs",
    hair: () => <path d="M17 32q0-16 15-16q15 0 15 15q-6-8-15-6q-9-2-15 7z" fill={INK} {...stroke} />,
    eyes: "glasses",
    mouth: "smile",
  },
  messy: {
    label: "Messy",
    shaded: true,
    hair: () => (
      <path
        d="M16 31l2-9-4-3 6-1 1-6 5 4 4-6 3 6 5-5 1 6 6-2-2 6 5 3-5 3 2 6q-6-6-14-6q-9 0-15 4z"
        fill={INK}
        {...stroke}
      />
    ),
    eyes: "closed",
    mouth: "o",
  },
  bun: {
    label: "Bun",
    back: () => <circle cx="32" cy="12" r="7" fill={INK} {...stroke} />,
    hair: () => <path d="M17 32q0-15 15-15q15 0 15 15q-6-7-15-7q-9 0-15 7z" fill={INK} {...stroke} />,
    eyes: "lashes",
    mouth: "smile",
    freckles: true,
  },
  long: {
    label: "Long",
    back: () => <path d="M14 34q-1-20 18-20q19 0 18 20v20h-8V36H22v18h-8z" fill={INK} {...stroke} />,
    hair: () => <path d="M18 33q2-13 14-14q12 1 14 14q-8-2-12-9q-4 7-16 9z" fill={INK} {...stroke} />,
    eyes: "lashes",
    mouth: "smirk",
  },
  curly: {
    label: "Curly",
    hair: (shade) => (
      <path
        d="M16 32q-4-3-1-8q-2-5 3-7q1-6 7-5q3-4 8-2q5-3 8 1q6-1 6 5q5 2 3 7q3 4-1 8q-3-6-9-6q-3 3-8 1q-4 3-9 0q-5 1-7 6z"
        fill={shade}
        {...stroke}
      />
    ),
    eyes: "dots",
    mouth: "grin",
    freckles: true,
  },
  beard: {
    label: "Beard",
    shaded: true,
    hair: () => <path d="M18 30q1-13 14-13q13 0 14 13q-5-5-14-5q-9 0-14 5z" fill={INK} {...stroke} />,
    eyes: "dots",
    mouth: "flat",
    beard: true,
  },
  cap: {
    label: "Cap",
    hair: (shade) => (
      <g {...stroke}>
        <path d="M16 31q0-16 16-16q16 0 16 16z" fill={shade} />
        <path d="M30 31h22q-2 4-10 4H30z" fill={INK} />
        <circle cx="32" cy="15" r="1.6" fill={INK} />
      </g>
    ),
    eyes: "wink",
    mouth: "smile",
  },
  bob: {
    label: "Bob",
    shaded: true,
    back: () => <path d="M15 36q-2-21 17-21q19 0 17 21q0 8-6 10V32H21v14q-6-2-6-10z" fill={INK} {...stroke} />,
    hair: () => <path d="M18 31q2-12 14-12q12 0 14 12h-28z" fill={INK} {...stroke} />,
    eyes: "dots",
    mouth: "tongue",
  },
  sleepy: {
    label: "Sleepy",
    hair: (shade) => <path d="M17 31q0-15 15-15q15 0 15 15q-3-4-7-4q-2 3-8 3q-6 0-8-3q-4 0-7 4z" fill={shade} {...stroke} />,
    eyes: "closed",
    mouth: "smile",
  },
  mohawk: {
    label: "Mohawk",
    shaded: true,
    hair: () => <path d="M27 24l1-10 4 3 4-4 1 11q-5-2-10 0z" fill={INK} {...stroke} />,
    eyes: "glasses",
    mouth: "grin",
  },
  pigtails: {
    label: "Pigtails",
    back: () => (
      <g {...stroke} fill={INK}>
        <circle cx="13" cy="30" r="5" />
        <circle cx="51" cy="30" r="5" />
      </g>
    ),
    hair: () => <path d="M17 32q0-15 15-15q15 0 15 15q-7-2-9-8q-5 6-21 8z" fill={INK} {...stroke} />,
    eyes: "dots",
    mouth: "o",
    freckles: true,
  },
};

export const FACE_IDS = Object.keys(FACES) as FaceId[];

export function isFaceId(value: string): value is FaceId {
  return value in FACES;
}

export function faceLabel(id: FaceId): string {
  return FACES[id].label;
}

/** One face, filling its box. */
export function Face({ id, className }: { id: FaceId; className?: string }) {
  const parts = FACES[id];
  const pattern = `oren-halftone-${useId().replace(/:/g, "")}`;
  const shade = `url(#${pattern})`;
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <pattern id={pattern} width="3.2" height="3.2" patternUnits="userSpaceOnUse">
          <rect width="3.2" height="3.2" fill="#d9d6cf" />
          <circle cx="1.6" cy="1.6" r="0.75" fill={INK} opacity="0.55" />
        </pattern>
      </defs>
      <circle cx="32" cy="32" r="32" fill={PAPER} />
      {parts.back?.(shade)}
      {/* Ears, then the head over them. */}
      <g {...stroke} fill={parts.shaded ? shade : SKIN}>
        <ellipse cx="17.5" cy="39" rx="3" ry="4" />
        <ellipse cx="46.5" cy="39" rx="3" ry="4" />
        <path d="M17 34q0 20 15 20q15 0 15-20q0-14-15-14q-15 0-15 14z" />
      </g>
      {parts.beard ? (
        <path d="M17.5 42q1 12 14.5 12q13.5 0 14.5-12q-3 3.5-7 3q-3 3.5-7.5 3.5q-4.5 0-7.5-3.5q-4 .5-7-3z" fill={INK} {...stroke} />
      ) : null}
      <Eyes kind={parts.eyes} />
      {parts.beard ? (
        <path d="M28.5 46.5h7" stroke={PAPER} strokeWidth={2} strokeLinecap="round" />
      ) : (
        <Mouth kind={parts.mouth} />
      )}
      {parts.freckles ? (
        <g fill={INK} opacity="0.7">
          <circle cx="22" cy="42" r="0.8" />
          <circle cx="24.5" cy="43.5" r="0.8" />
          <circle cx="42" cy="42" r="0.8" />
          <circle cx="39.5" cy="43.5" r="0.8" />
        </g>
      ) : null}
      {parts.hair(shade)}
    </svg>
  );
}
