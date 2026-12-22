/**
 * The React component for every component in oren's catalog. Typed against the
 * catalog's own list (packages/genui/src/components.ts), so the catalog cannot
 * offer a component this renderer lacks.
 */
import type { UiComponentType } from "@oren/genui/components";
import type { ComponentRegistry } from "@json-render/react";

import { Markdown, Text } from "./content";
import { Meter, Table } from "./data";
import { Button, CheckboxGroup, Input, Listbox, Textarea } from "./inputs";
import { Dialog, ScrollArea, Stack, Tabs } from "./layout";
import { Canvas, Chart, Sparkline } from "./plot";

export const UI_REGISTRY = {
  Stack,
  Text,
  Markdown,
  Listbox,
  Table,
  Dialog,
  Input,
  Textarea,
  CheckboxGroup,
  Tabs,
  ScrollArea,
  Button,
  Meter,
  Sparkline,
  Chart,
  Canvas,
} satisfies Record<UiComponentType, ComponentRegistry[string]> as ComponentRegistry;
