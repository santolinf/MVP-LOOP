import { expect, test, type Page } from "@playwright/test";

// A code asked for moments ago, for example from the app, must still be usable on the website (ADR 0002).
// The API is stubbed; the limits themselves have their own tests.

/** Refuses every send as too soon and records the codes submitted. */
async function stubApi(page: Page): Promise<unknown[]> {
  const submitted: unknown[] = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (path === "/auth/otp/request") return json({ status: 429 }, 429);
    if (path === "/auth/otp/verify") {
      submitted.push((route.request().postDataJSON() as { code: string }).code);
      return json({}, 401);
    }
    return json({}, 401);
  });
  return submitted;
}

test("a refused send still lets the contractor enter a code they already have", async ({ page }) => {
  const submitted = await stubApi(page);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("grace@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();

  await expect(page.getByRole("status")).toContainText("We haven't sent a new code");
  await page.getByLabel("Your code").fill("123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("That code didn't work");
  expect(submitted).toEqual(["123456"]);
});
