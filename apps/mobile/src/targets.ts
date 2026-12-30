import type { ReturnTargetId } from "@loop/domain";

/** Links go only to allow-listed targets, each with a screen in the app. */
export const TARGETS = {
  MY_LOOP: { label: "BACK TO MY LOOP", href: "/" },
  AVAILABILITY: { label: "CONFIRM OR UPDATE", href: "/availability" },
  INTRODUCE: { label: "INVITE A CONTRACTOR", href: "/invite" },
  FOUNDING: { label: "VIEW FOUNDING", href: "/founding" },
  JOIN_CV: { label: "REVIEW MY CV", href: "/cv" },
} as const satisfies Record<ReturnTargetId, { label: string; href: string }>;
