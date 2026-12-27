import { expect, test, type Page } from "@playwright/test";

// The one-touch "still the same" link in reminder emails (B4). The API is stubbed; its rules have their own tests.
const TOKEN = "e2e-confirm-token-0123456789abcdefghij";

type Result = { outcome: string; reason: string | null; returnTarget: string | null; colour: string | null };

/** Stubs every API call and returns the bodies sent to the redeem endpoint. */
async function stubApi(page: Page, result: Result): Promise<unknown[]> {
  const redeemed: unknown[] = [];
  await page.route("**/api/v1/**", (route) => {
    if (new URL(route.request().url()).pathname.endsWith("/confirm-links/redeem")) {
      redeemed.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
    }
    return route.fulfill({ status: 401, contentType: "application/problem+json", body: "{}" });
  });
  return redeemed;
}

test("confirms only after the button is pressed", async ({ page }) => {
  const redeemed = await stubApi(page, { outcome: "CONFIRMED", reason: null, returnTarget: null, colour: "LIME" });
  await page.goto(`/confirm?t=${TOKEN}`);

  const button = page.getByRole("button", { name: "Yes, nothing has changed" });
  await expect(button).toBeVisible();
  // A mail scanner that opens the link, and even runs its scripts, must confirm nothing.
  await page.waitForLoadState("networkidle");
  expect(redeemed).toEqual([]);

  await button.click();
  await expect(page.getByRole("heading", { level: 1, name: "Availability confirmed" })).toBeVisible();
  expect(redeemed).toEqual([{ token: TOKEN }]);
});

test("says only that the check-in was recorded while the status stays grey", async ({ page }) => {
  await stubApi(page, { outcome: "CONFIRMED", reason: null, returnTarget: null, colour: "GREY" });
  await page.goto(`/confirm?t=${TOKEN}`);
  await page.getByRole("button", { name: "Yes, nothing has changed" }).click();

  await expect(page.getByRole("status")).toContainText("Please update your availability");
  await expect(page.getByText("up to date")).toHaveCount(0);
});

test("a used link sends the contractor through sign-in to availability", async ({ page }) => {
  await stubApi(page, { outcome: "SIGN_IN_REQUIRED", reason: "USED", returnTarget: "AVAILABILITY", colour: null });
  await page.goto(`/confirm?t=${TOKEN}`);
  await page.getByRole("button", { name: "Yes, nothing has changed" }).click();

  await expect(page.getByRole("status")).toContainText("already been used");
  await page.getByRole("link", { name: "Check my availability" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fmy-loop%2Favailability$/);
});

test("a link with no token offers sign-in without calling the API", async ({ page }) => {
  const redeemed = await stubApi(page, { outcome: "CONFIRMED", reason: null, returnTarget: null, colour: "LIME" });
  await page.goto("/confirm");

  await expect(page.getByRole("status")).toContainText("isn't valid");
  await expect(page.getByRole("button", { name: "Yes, nothing has changed" })).toHaveCount(0);
  expect(redeemed).toEqual([]);
});
