import { describe, expect, it } from "vitest";
import { allMessages, fromNotifications, unreadTotal } from "../inbox";

const messages = { unreadCount: 1, items: [{ id: "m1", subject: "Welcome", body: "b", target: null, createdAt: "2026-12-01T09:00:00Z", read: false }] };
const notifications = {
  unreadCount: 1,
  items: [{ id: "n1", kind: "REMINDER" as const, title: "Check in", body: "b", target: "AVAILABILITY", createdAt: "2026-12-02T09:00:00Z", read: false, open: true }],
};

describe("inbox", () => {
  it("shows reminders among LOOP messages, newest first, and alone under notifications", () => {
    expect(allMessages(messages, notifications).map((i) => [i.id, i.source])).toEqual([
      ["n1", "notification"],
      ["m1", "message"],
    ]);
    expect(fromNotifications(notifications).map((i) => i.id)).toEqual(["n1"]);
  });

  it("counts each unread item once", () => {
    expect(unreadTotal(messages, notifications)).toBe(2);
    expect(unreadTotal(undefined, undefined)).toBe(0);
  });
});
