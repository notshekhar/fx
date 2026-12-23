/**
 * Lists that reach beyond the sidebar's computer: a row on another one says
 * which. Null, the default, is a list of one computer's threads, where every
 * row would say the same.
 */
import type { EnvironmentId } from "@loop/contracts";
import { createContext } from "react";

export const SidebarComputerContext = createContext<EnvironmentId | null>(null);
