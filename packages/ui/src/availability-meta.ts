import type { AvailabilityColour } from "@loop/contracts";

/**
 * Public label and icon for each server-supplied availability colour (labels per ADR 0010). Pure data with no
 * DOM or React, so the web badge and the mobile app render the same wording. Styling stays with each client:
 * Tailwind classes live in the web badge, native styles in the app. Colour is always shown with label and icon.
 */
export interface AvailabilityMeta {
  label: string;
  icon: string;
}

export const AVAILABILITY_META: Readonly<Record<AvailabilityColour, AvailabilityMeta>> = {
  LIME: { label: "Available Now", icon: "✓" },
  ORANGE: { label: "Available Soon", icon: "◔" },
  RED: { label: "In Contract", icon: "✕" },
  BLUE: { label: "Permanently Employed", icon: "▣" },
  GREY: { label: "Unconfirmed", icon: "?" },
};
