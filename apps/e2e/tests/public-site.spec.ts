import { expect, test } from "@playwright/test";

test.describe("public marketing site", () => {
  test("landing page shows the hero and routes to the join flow", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("link", { name: /^Join LOOP/ }).first().click();
    await expect(page).toHaveURL(/\/join$/);
    await expect(page.getByRole("heading", { level: 1, name: "Before we get started" })).toBeVisible();
  });

  for (const [path, heading] of [
    ["/introduce", /./],
    ["/founding", /Help build LOOP/],
  ] as const) {
    test(`${path} renders`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    });
  }
});

test("footer links to the Terms, the Privacy Notice and support", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Legal and support" });
  await expect(footer.getByRole("link", { name: "support@join-loop.com" })).toHaveAttribute("href", "mailto:support@join-loop.com");
  await footer.getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contractor Terms & Conditions" })).toBeVisible();
  await footer.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contractor Privacy Notice" })).toBeVisible();
});

test.describe("eligibility gate (A1)", () => {
  test("non-UK answer shows a message and blocks continuing", async ({ page }) => {
    await page.goto("/join");
    await page.getByRole("group", { name: /UK based/ }).getByLabel("No").check();
    await expect(page.getByRole("status")).toContainText("Thanks for your interest in LOOP");
    await expect(page.getByRole("button", { name: /Continue/ })).toBeDisabled();
  });

  test("UK but no right to work is rejected", async ({ page }) => {
    await page.goto("/join");
    await page.getByRole("group", { name: /UK based/ }).getByLabel("Yes").check();
    await page.getByRole("group", { name: /right to work/ }).getByLabel("No").check();
    await expect(page.getByRole("status")).toBeVisible();
    await expect(page.getByRole("button", { name: /Continue/ })).toBeDisabled();
  });

  test("eligible contractor continues to create their account", async ({ page }) => {
    await page.goto("/join");
    await page.getByRole("group", { name: /UK based/ }).getByLabel("Yes").check();
    await page.getByRole("group", { name: /right to work/ }).getByLabel("Yes").check();
    await page.getByRole("button", { name: /Continue/ }).click();
    await expect(page).toHaveURL(/\/join\/register$/);
  });
});

test.describe("referral capture (B5)", () => {
  const KEY = "loop.referral.code";

  test("stores a valid ?ref= code, upper-cased", async ({ page }) => {
    await page.goto("/?ref=abcd2345");
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), KEY)).toBe("ABCD2345");
  });

  test("ignores malformed codes", async ({ page }) => {
    await page.goto("/?ref=%3Cscript%3E");
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
  });
});

test("the Privacy page lets a visitor stop being counted, and undo it", async ({ page }) => {
  let counted = true;
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const mine = request.url().endsWith("/public/visit-counting");
    if (mine && request.method() === "PUT") counted = (request.postDataJSON() as { counted: boolean }).counted;
    return route.fulfill({ status: mine ? 200 : 401, contentType: "application/json", body: JSON.stringify(mine ? { counted } : {}) });
  });
  await page.goto("/privacy");
  await page.getByRole("button", { name: "Don’t count my visit" }).click();
  await expect(page.getByText("Your visits from this browser are not counted.")).toBeVisible();
  await page.getByRole("button", { name: "Count my visit again" }).click();
  await expect(page.getByRole("button", { name: "Don’t count my visit" })).toBeVisible();
  expect(counted).toBe(true);
});

// Issue #80: invitation links open the homepage, so the code has to survive the walk to registration. B5: the invited
// person sees who the link belongs to, and can say they did not introduce them.
for (const [answer, sent] of [["Yes", "ABCD2345"], ["No", undefined]] as const) {
  test(`an introduction link reaches registration and is ${sent ? "credited on Yes" : "dropped on No"}`, async ({ page }) => {
    const bodies: { referralCode?: string; registration?: { declinedLinkIntroduction?: boolean } }[] = [];
    await page.route("**/api/v1/**", (route) => {
      const request = route.request();
      const isCodeRequest = request.method() === "POST" && request.postData()?.includes('"REGISTER"');
      const isCodeCheck = request.url().includes("/referrals/code/");
      if (isCodeRequest) bodies.push(request.postDataJSON());
      return route.fulfill({
        status: isCodeRequest || isCodeCheck ? 200 : 401,
        contentType: "application/json",
        body: JSON.stringify(isCodeRequest ? { expiresInSeconds: 600 } : isCodeCheck ? { valid: true, referrerFirstName: "Rowan" } : {}),
      });
    });
    await page.goto("/?ref=abcd2345");
    // No waiting: an early tap, before the page hydrates, must not lose the code.
    await page.getByRole("link", { name: /^Join LOOP/ }).first().click();
    await page.getByRole("group", { name: /UK based/ }).getByLabel("Yes").check();
    await page.getByRole("group", { name: /right to work/ }).getByLabel("Yes").check();
    await page.getByRole("button", { name: /Continue/ }).click();
    await page.getByLabel("Full name").fill("Ada Lovelace");
    await page.getByLabel("Email address").fill("ada@example.com");
    await page.getByLabel("Mobile number").fill("07700 900123");
    await expect(page.getByText("You were invited by Rowan")).toBeVisible();
    const asked = page.getByRole("group", { name: "Did someone introduce you to LOOP?" });
    await expect(asked.getByLabel("Yes")).toBeChecked();
    await asked.getByLabel(answer).check();
    await page.getByLabel(/I agree to the LOOP Contractor Terms & Conditions/).check();
    await page.getByRole("button", { name: "Email me a code" }).click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]?.referralCode).toBe(sent);
    expect(bodies[0]?.registration?.declinedLinkIntroduction).toBe(sent === undefined);
  });
}
