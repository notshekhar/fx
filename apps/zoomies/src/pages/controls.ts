/** The page's own switches and choices. */

/** Shows what is set now. */
export type Control<T> = (value: T) => void;

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, attributes: Record<string, string> = {}, ...content: (Node | string)[]): HTMLElementTagNameMap[Tag] {
  const made = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
  made.append(...content);
  return made;
}

export const row = (title: string, about: string, control: HTMLElement): HTMLElement =>
  element("div", { class: "row" }, element("div", {}, element("b", {}, title), ...(about ? [element("p", {}, about)] : [])), control);

export function toggle(label: string, onChange: (isOn: boolean) => void): { box: HTMLElement; show: (isOn: boolean, isDisabled?: boolean) => void } {
  const box = element("button", { type: "button", role: "switch", class: "switch", "aria-label": label });
  box.addEventListener("click", () => onChange(box.getAttribute("aria-checked") !== "true"));
  return {
    box,
    show: (isOn, isDisabled = false) => {
      box.setAttribute("aria-checked", String(isOn));
      box.disabled = isDisabled;
    },
  };
}

export function choice<T extends string>(label: string, options: readonly T[], onPick: (option: T) => void): { box: HTMLElement; show: Control<T> } {
  const buttons = options.map((option) => {
    const button = element("button", { type: "button", role: "radio" }, option);
    button.addEventListener("click", () => onPick(option));
    return { option, button };
  });
  const box = element("div", { role: "radiogroup", class: "choice", "aria-label": label }, ...buttons.map(({ button }) => button));
  return { box, show: (picked) => buttons.forEach(({ option, button }) => button.setAttribute("aria-checked", String(option === picked))) };
}
