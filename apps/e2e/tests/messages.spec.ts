import { expect, test, type Page } from "@playwright/test";

// The My LOOP inbox (Phase 7): LOOP team messages and system notifications with read state. The API is stubbed.

const MESSAGE = { id: "m1", subject: "Welcome aboard", body: "Good to have you.", createdAt: "2026-12-01T09:00:00Z", read: false };
const NOTICE = { id: "n1", kind: "REMINDER", title: "Time to check in", body: "Is your availability still right?", target: "AVAILABILITY", createdAt: "2026-12-02T09:00:00Z", read: false };

/** Serves the inbox and remembers what was marked read. `items: null` makes both lists fail. */
async function stubApi(page: Page, items: { messages: (typeof MESSAGE)[]; notices: (typeof NOTICE)[] } | null): Promise<string[]> {
  const marked: string[] = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const read = <T extends { id: string; read: boolean }>(list: T[]) => list.map((i) => ({ ...i, read: i.read || marked.includes(i.id) }));
    if (path === "/me") return json({ id: "c1", firstName: "Test", lastName: "Contractor", live: true, paused: false });
    if (route.request().method() === "POST" && path.endsWith("/read")) {
      marked.push(path.split("/").at(-2) as string);
      return json({});
    }
    if (path === "/me/messages") return items ? json({ items: read(items.messages), unreadCount: 0 }) : json({}, 500);
    if (path === "/me/notifications") return items ? json({ items: read(items.notices), unreadCount: 0 }) : json({}, 500);
    return json({}, 404);
  });
  return marked;
}

test("unread items are marked new and become read when opened", async ({ page }) => {
  const marked = await stubApi(page, { messages: [MESSAGE], notices: [NOTICE] });
  await page.goto("/my-loop/messages");

  const messages = page.getByRole("region", { name: "Messages from LOOP" });
  const message = messages.getByRole("button", { name: /Welcome aboard/ });
  await expect(message).toContainText("New");
  await expect(messages.getByText("Good to have you.")).toHaveCount(0);
  expect(marked).toEqual([]);

  await message.click();
  await expect(messages.getByText("Good to have you.")).toBeVisible();
  await expect(message).not.toContainText("New");
  expect(marked).toEqual(["m1"]);

  const notices = page.getByRole("region", { name: "Notifications" });
  await notices.getByRole("button", { name: /Time to check in/ }).click();
  await expect(notices.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/my-loop/availability");
  expect(marked).toEqual(["m1", "n1"]);
});

test("a target that is not allow-listed gets no link", async ({ page }) => {
  await stubApi(page, { messages: [], notices: [{ ...NOTICE, target: "https://example.com" }] });
  await page.goto("/my-loop/messages");
  const notices = page.getByRole("region", { name: "Notifications" });
  await notices.getByRole("button", { name: /Time to check in/ }).click();
  await expect(notices.getByText("Is your availability still right?")).toBeVisible();
  await expect(notices.getByRole("link")).toHaveCount(0);
});

test("an empty inbox says so", async ({ page }) => {
  await stubApi(page, { messages: [], notices: [] });
  await page.goto("/my-loop/messages");
  await expect(page.getByText("Welcome to your LOOP inbox.")).toBeVisible();
  await expect(page.getByText("Reminders and confirmations will appear here.")).toBeVisible();
});

test("a failure to load is shown", async ({ page }) => {
  await stubApi(page, null);
  await page.goto("/my-loop/messages");
  await expect(page.getByRole("alert").first()).toContainText("We couldn’t load these");
});
