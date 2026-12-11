import { expect, test, type Page } from "@playwright/test";

// Deleting the account needs an emailed one-time code (D16). The API is stubbed; the server checks the code.

interface Call {
  path: string;
  body: unknown;
}

async function stubApi(page: Page, opts: { deleteStatus?: number; codeStatus?: number } = {}): Promise<Call[]> {
  const writes: Call[] = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (route.request().method() !== "GET") {
      writes.push({ path, body: route.request().postDataJSON() });
      if (path === "/me/delete-account/code") {
        return opts.codeStatus && opts.codeStatus !== 200
          ? json({}, opts.codeStatus)
          : json({ accepted: true, resendAfterSeconds: 60, expiresInSeconds: 600 });
      }
      if (path === "/me/delete-account") return opts.deleteStatus ? json({}, opts.deleteStatus) : json({ status: "ERASURE_REQUESTED" }, 202);
      return json({ ok: true });
    }
    if (path === "/me") return json({ id: "c1", firstName: "Test", lastName: "Contractor", live: true, paused: false });
    if (path === "/me/consents") return json({ items: [] });
    return json({}, 404);
  });
  return writes;
}

test("deleting needs the emailed code and the word DELETE", async ({ page }) => {
  const writes = await stubApi(page);
  await page.goto("/my-loop/privacy");
  const del = page.getByRole("button", { name: "Delete my account" });
  await expect(del).toBeDisabled();
  await expect(page.getByLabel("Code from your email")).toHaveCount(0);

  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from your email").fill("123456");
  await expect(del).toBeDisabled();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await expect(del).toBeEnabled();
  await del.click();

  await expect(page).toHaveURL(/\/$/);
  expect(writes).toEqual([
    { path: "/me/delete-account/code", body: null },
    { path: "/me/delete-account", body: { confirm: true, code: "123456" } },
  ]);
});

test("a wrong code is explained and nothing is lost", async ({ page }) => {
  await stubApi(page, { deleteStatus: 403 });
  await page.goto("/my-loop/privacy");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from your email").fill("000000");
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete my account" }).click();

  await expect(page.getByRole("alert")).toContainText("That code didn’t work");
  await expect(page).toHaveURL(/\/my-loop\/privacy$/);
});

test("asking for a code too soon says so", async ({ page }) => {
  await stubApi(page, { codeStatus: 429 });
  await page.goto("/my-loop/privacy");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("alert")).toContainText("very recently");
});
