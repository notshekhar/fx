/**
 * Settings → Appearance → Profile picture: the faces, and a last slot for a
 * picture of your own.
 *
 * The own-picture slot does two jobs, so it never needs a second control:
 * empty, it asks for a file; filled, the first click picks it like any face
 * and a click while it is already chosen replaces it.
 */
import { ImagePlusIcon, PencilIcon } from "lucide-react";
import { useRef, type ChangeEvent, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { AVATAR_ACCEPT, avatarFromFile } from "./customAvatar";
import { CUSTOM_AVATAR, Face, FACE_IDS, faceLabel } from "./faces";

const SWATCH_CLASS =
  "group relative flex size-9 items-center justify-center rounded-full outline-none transition-[box-shadow,transform] hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring";

function swatchRing(selected: boolean): string {
  return selected ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "ring-1 ring-border/60";
}

function Swatch(props: {
  readonly label: string;
  readonly selected: boolean;
  readonly onClick: () => void;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.selected}
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className={cn(SWATCH_CLASS, swatchRing(props.selected), props.className)}
    >
      {props.children}
    </button>
  );
}

function OwnPictureSwatch(props: {
  readonly image: string;
  readonly selected: boolean;
  readonly onChoose: () => void;
  readonly onUpload: (image: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const hasImage = props.image !== "";

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared so picking the same file again still fires a change.
    event.target.value = "";
    if (!file) return;
    try {
      props.onUpload(await avatarFromFile(file));
    } catch {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Couldn't use that picture",
          description: "Pick a PNG, JPEG, WebP or GIF image.",
        }),
      );
    }
  };

  const onClick = () => {
    if (hasImage && !props.selected) props.onChoose();
    else input.current?.click();
  };

  const label = !hasImage ? "Add your own picture" : props.selected ? "Change your picture" : "Your picture";
  return (
    <Swatch
      label={label}
      selected={props.selected}
      onClick={onClick}
      className={
        hasImage || props.selected
          ? undefined
          : "border border-dashed border-border text-muted-foreground ring-0 hover:text-foreground"
      }
    >
      {hasImage ? (
        <>
          <img alt="" src={props.image} className="size-full rounded-full object-cover" />
          {props.selected ? (
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
              <PencilIcon className="size-3.5" />
            </span>
          ) : null}
        </>
      ) : (
        <ImagePlusIcon className="size-4" />
      )}
      <input ref={input} type="file" accept={AVATAR_ACCEPT} className="hidden" onChange={(e) => void onFile(e)} />
    </Swatch>
  );
}

export function ProfilePicturePicker(props: {
  readonly value: string;
  /** The stored own picture as a data URL; empty when there is none. */
  readonly image: string;
  readonly onChange: (id: string) => void;
  readonly onUpload: (image: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Profile picture" className="grid grid-cols-7 gap-1.5 sm:w-72">
      {FACE_IDS.map((id) => (
        <Swatch key={id} label={faceLabel(id)} selected={props.value === id} onClick={() => props.onChange(id)}>
          <Face id={id} className="size-full" />
        </Swatch>
      ))}
      <OwnPictureSwatch
        image={props.image}
        selected={props.value === CUSTOM_AVATAR}
        onChoose={() => props.onChange(CUSTOM_AVATAR)}
        onUpload={props.onUpload}
      />
    </div>
  );
}
