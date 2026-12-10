import { expect, test, type Page } from "@playwright/test";

// "Sign out everywhere" on Privacy & visibility (ADR 0003). The API is stubbed; revocation has its own tests.

/** Stubs every API call; the contractor counts as signed in until logout-all succeeds. */
async function stubApi(page: Page, logoutStatus: number): Promise<string[]> {
  const writes: string[] = [];
  let signedIn = true;
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (route.request().method() !== "GET") {
      writes.push(path);
      if (path === "/auth/logout-all" && logoutStatus === 200) signedIn = false;
      return json({ ok: true, revoked: 2 }, logoutStatus);
    }
    if (!signedIn) return json({}, 401);
    if (path === "/me") return json({ id: "c1", firstName: "Test", lastName: "Contractor", live: true, paused: false });
    if (path === "/me/consents") return json({ items: [] });
    return json({}, 404);
  });
  return writes;
}

test("signs out every device and returns to the home page", async ({ page }) => {
  const writes = await stubApi(page, 200);
  await page.goto("/my-loop/privacy");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Log in" })).toBeVisible();
  expect(writes).toEqual(["/auth/logout-all"]);
});

test("a failure is shown and the contractor stays on the page", async ({ page }) => {
  await stubApi(page, 500);
  await page.goto("/my-loop/privacy");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();

  await expect(page.getByRole("alert")).toContainText("couldn’t sign you out everywhere");
  await expect(page).toHaveURL(/\/my-loop\/privacy$/);
});
