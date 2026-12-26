/** The paw in the menu bar, or the tray. */
import { app, Menu, type MenuItemConstructorOptions, Tray } from "electron";
import { join } from "node:path";

import { isFull, kindsOf, toggled } from "pet-engine/desktop/choosing";
import { ANIMALS, PET_SIZES, type SurpriseName } from "pet-engine";
import type { PetSettingsStore } from "pet-engine/desktop/settings";

import type { LoginItem } from "./loginItem";

export interface PetMenuDeps {
  readonly settings: PetSettingsStore;
  readonly login: LoginItem;
  readonly canHear: boolean;
  readonly assets: string;
  readonly openSettings: () => void;
  readonly surprise: (name?: SurpriseName) => void;
  readonly drawSurfaces: () => void;
}

const SURPRISES: readonly (readonly [SurpriseName, string])[] = [["tornado", "Tornado"], ["treat", "Something to eat"], ["dot", "Red dot"], ["ufo", "UFO"], ["ball", "Beach ball"], ["balloon", "Balloon"], ["cloud", "Rain cloud"]];

const capitalized = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

export class PetMenu {
  readonly #deps: PetMenuDeps;
  /** Kept: a tray icon nobody holds on to disappears. */
  #tray: Tray | null = null;

  constructor(deps: PetMenuDeps) {
    this.#deps = deps;
  }

  show(): void {
    // A Mac paints a template in the menu bar's own colour.
    this.#tray = new Tray(join(this.#deps.assets, process.platform === "darwin" ? "pawTemplate.png" : "icon-small.png"));
    this.#tray.setToolTip(app.getName());
    // On a Mac every click opens the menu. On Windows that is the right button, and the left one opens the app.
    if (process.platform !== "darwin") this.#tray.on("click", this.#deps.openSettings);
    this.#deps.settings.onChange(() => this.#fill());
    this.#fill();
  }

  #fill(): void {
    this.#tray?.setContextMenu(Menu.buildFromTemplate(this.#items()));
  }

  #items(): MenuItemConstructorOptions[] {
    const { settings, login, canHear, openSettings, surprise } = this.#deps;
    const { on, followsCursor, inCage, hears, speaks, size } = settings.current;
    return [
      { label: `Show ${app.getName()} Window`, accelerator: "CmdOrCtrl+,", click: openSettings },
      { type: "separator" },
      { label: "On the screen", type: "checkbox", checked: on, click: () => settings.save({ on: !on }) },
      { label: "Follow the mouse", type: "checkbox", checked: followsCursor, enabled: on, click: () => settings.save({ followsCursor: !followsCursor }) },
      { label: "Locked in the cage", type: "checkbox", checked: inCage, enabled: on, click: () => settings.save({ inCage: !inCage }) },
      ...(canHear ? [{ label: "React to sounds", type: "checkbox", checked: hears, enabled: on && !followsCursor, click: () => settings.save({ hears: !hears }) } as const] : []),
      { label: "Let them be heard", type: "checkbox", checked: speaks, enabled: on, click: () => settings.save({ speaks: !speaks }) },
      { type: "separator" },
      // They happen by themselves too. On the large floor, where a pet follows the mouse, there are none, and none fits into the cage.
      { label: "Surprise them", enabled: on && !followsCursor && !inCage, submenu: [{ label: "Anything", click: () => surprise() }, { type: "separator" }, ...SURPRISES.map(([name, label]) => ({ label, click: () => surprise(name) }))] },
      { label: "Pets", submenu: this.#pets() },
      { label: "Size", submenu: PET_SIZES.map((value) => ({ label: capitalized(value), type: "radio", checked: value === size, click: () => settings.save({ size: value }) })) },
      { label: "Debug", submenu: this.#debug() },
      { type: "separator" },
      ...(login.canChange ? [{ label: "Open at login", type: "checkbox", checked: login.isOn, click: () => this.#toggleLogin() } as const, { type: "separator" } as const] : []),
      { label: `Quit ${app.getName()}`, accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
    ];
  }

  /** For whoever wonders what they stand on, or wants to give them something else. */
  #debug(): MenuItemConstructorOptions[] {
    const { settings, drawSurfaces } = this.#deps;
    const { on, followsCursor, inCage, showsSurfaces } = settings.current;
    return [
      { label: "Show surfaces", type: "checkbox", checked: showsSurfaces, enabled: on, click: () => settings.save({ showsSurfaces: !showsSurfaces }) },
      // Nobody stands on them while they follow the mouse or sit in the cage.
      { label: "Draw floors and boxes…", enabled: on && !followsCursor && !inCage, click: drawSurfaces },
    ];
  }

  /** Several can be on the screen at once. */
  #pets(): MenuItemConstructorOptions[] {
    const { settings } = this.#deps;
    const { current } = settings;
    const kinds = kindsOf(current);
    return ANIMALS.map(({ id, name }) => ({ label: name, type: "checkbox", checked: kinds.includes(id), enabled: kinds.includes(id) || !isFull(current), click: () => settings.save({ ...toggled(current, id) }) }));
  }

  #toggleLogin(): void {
    const { login } = this.#deps;
    login.set(!login.isOn);
    this.#fill();
  }
}
