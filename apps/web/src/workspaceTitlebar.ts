/**
 * A page header's left inset while the sidebar is collapsed. The title bar
 * keeps the sidebar's header — and the line after it — where they were
 * (AppSidebarLayout's band); only the panel below closes. So the page's
 * header starts past that band, not right after the rail.
 */
export const COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS =
  "[[data-sidebar-state=collapsed]_&]:pl-[calc(var(--sidebar-width)+1.25rem)]";
