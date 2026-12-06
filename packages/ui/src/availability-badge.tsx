import type { AvailabilityColour } from "@loop/contracts";
import { AVAILABILITY_META } from "./availability-meta.js";

const CLASS_NAMES: Record<AvailabilityColour, string> = {
  LIME: "bg-panel-2 text-lime",
  ORANGE: "bg-panel-2 text-orange",
  RED: "bg-panel-2 text-red",
  BLUE: "bg-panel-2 text-blue",
  GREY: "bg-panel-2 text-grey",
};

/** Colour is always rendered with label + icon; the colour value comes from the API. */
export function AvailabilityBadge({ colour }: { colour: AvailabilityColour }) {
  const m = AVAILABILITY_META[colour];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${CLASS_NAMES[colour]}`}>
      <span aria-hidden="true">{m.icon}</span>
      <span>{m.label}</span>
    </span>
  );
}
