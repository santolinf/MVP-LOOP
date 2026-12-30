import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "./cv-fixture";

// Spec C2 acceptance journey, in the V33 reference order (issue #18):
// eligibility -> account (issue #41) -> CV upload -> profile review -> availability -> preferences -> GO LIVE -> get the app -> My LOOP -> edit my profile.
// Needs the API, Postgres, MinIO, ClamAV and Mailpit (docker compose up -d), so it only runs with E2E_API=1.
// The sign-in code is read from Mailpit's HTTP API; there is no test-only bypass in the product.
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
// A 1x1 PNG used as the profile photograph chosen during registration.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test.skip(!process.env.E2E_API, "@api journey: set E2E_API=1 with the API stack running");

async function otpFor(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const found = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as {
      messages?: { ID: string }[];
    };
    const id = found.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text?: string };
      const code = msg.Text?.match(/\b(\d{6})\b/)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("No sign-in code arrived in Mailpit");
}

test("@api new contractor follows the V33 journey from eligibility to My LOOP", async ({ page }) => {
  // The whole journey (CV upload + malware scan, OTP, six steps) legitimately takes longer than the 30s default, especially against a remote stack.
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `e2e+${stamp}@example.com`;
  const mobile = `07700 9${String(stamp).slice(-5)}`;
  const step = (n: number) => expect(page.getByText(`Step ${n} of 6`, { exact: true })).toBeVisible();

  // 1. Eligibility, then the account: name, email, mobile and a one-time code; terms are not pre-ticked.
  await page.goto("/join");
  await page.getByRole("group", { name: /UK based/ }).getByLabel("Yes").check();
  await page.getByRole("group", { name: /right to work/ }).getByLabel("Yes").check();
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page).toHaveURL(/\/join\/register$/);
  await step(1);
  const terms = page.getByLabel(/I agree to the LOOP Contractor Terms & Conditions/);
  await expect(terms).not.toBeChecked();
  await page.getByLabel("Full name").fill("Ada Lovelace");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Mobile number").fill(mobile);
  await page.getByRole("group", { name: "Did someone introduce you to LOOP?" }).getByLabel("No").check();
  // Everything is saved with the code request, so nothing is sent until the Terms are accepted.
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("alert")).toContainText("accept the Terms");
  await terms.check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  // Sending the email can take a few seconds when the stack is busy.
  await expect(page.getByRole("status")).toContainText(email, { timeout: 20_000 });
  // Leaving to read the code must not lose the page, even if the browser reloads it.
  await page.reload();
  await page.getByLabel(/One-time code/).fill(await otpFor(email));
  await page.getByRole("button", { name: /Continue/ }).click();

  // 2. CV upload.
  await expect(page).toHaveURL(/\/join\/cv$/);
  await step(2);
  // Choosing the file uploads it; there is no separate button.
  await page.locator('input[type="file"]').setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: textPdf() });

  // 3. Profile review. Upload, malware scan and promotion all happen before this navigation, so allow for them.
  // CV auto-population is deferred, so the contractor types the details; every starred field is required.
  await expect(page).toHaveURL(/\/join\/profile\?upload=/, { timeout: 30_000 });
  await step(3);
  await expect(page.getByRole("heading", { name: "Review your CV profile" })).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Ada Lovelace");
  await page.locator('input[type="file"]').setInputFiles({ name: "ada.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Photo saved.")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Professional title").fill("Senior platform engineer");
  await page.getByLabel(/Key skills/).fill("Kubernetes, Go");
  await page.getByLabel("Your current town or city").fill("Edinburgh");
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page.getByRole("alert")).toContainText("at least 5 relevant skills");
  await expect(page.getByRole("alert")).toContainText("Confirm that your current location is correct");
  await page.getByLabel(/Key skills/).fill("Kubernetes, Go, Terraform, AWS, Linux");
  await page.getByLabel("Preferred role 1").fill("Platform Engineer");
  await page.getByLabel(/I confirm my current location is correct/).check();
  await page.getByRole("button", { name: /Continue/ }).click();

  // 4. Availability (the old "About you" step no longer exists).
  await expect(page).toHaveURL(/\/join\/availability$/);
  await step(4);
  await expect(page.getByRole("heading", { name: "What's your current situation?" })).toBeVisible();
  await page.getByLabel("Available now").check();
  await page.getByRole("button", { name: /Continue/ }).click();

  // GO LIVE cannot be reached early: the server reports the missing preferences as a blocker.
  await expect(page).toHaveURL(/\/join\/preferences$/);
  await page.goto("/join/review");
  await expect(page.getByRole("status")).toContainText("Complete your contract preferences");
  await expect(page.getByRole("button", { name: /Go LIVE/ })).toBeDisabled();
  await page.goto("/join/preferences");

  // 5. Preferences: required answers block the step.
  await step(5);
  await expect(page.getByRole("heading", { name: "Your contract preferences" })).toBeVisible();
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page.getByRole("alert")).toContainText("Enter your target day rate");
  await expect(page).toHaveURL(/\/join\/preferences$/);
  await page.getByLabel(/Target day rate/).fill("600");
  await page.getByLabel(/Minimum acceptable day rate/).fill("500");
  await page.getByRole("group", { name: /IR35 preference/ }).getByLabel("Outside").check();
  await page.getByRole("group", { name: "Do you currently use an umbrella company?" }).getByLabel("No").check();
  await expect(
    page.getByText("Only select regions where you would genuinely consider attending a workplace regularly. You can specify individual towns or cities below."),
  ).toBeVisible();
  await page.getByLabel("Scotland").check();
  // Additional towns/cities are separate, removable selections.
  const places = page.getByLabel("Additional towns or cities (optional)");
  for (const town of ["Edinburgh", "Glasgow", "Stirling"]) {
    await places.fill(town);
    await page.getByRole("option", { name: new RegExp(`^${town},`) }).click();
  }
  await page.getByRole("button", { name: "Remove Glasgow, Scotland" }).click();
  await expect(page.getByRole("list", { name: "Selected towns and cities" }).getByRole("listitem")).toHaveCount(2);
  await page.getByLabel(/I confirm these are the locations/).check();
  await page.getByRole("group", { name: /security clearance/ }).getByLabel("No").check();
  // Saying yes to UK-wide remote also selects Remote, so the two answers cannot contradict each other.
  await page.getByRole("group", { name: /fully remote contracts anywhere/ }).getByLabel("Yes").check();
  await expect(page.getByRole("group", { name: /Work pattern preference/ }).getByLabel("Remote")).toBeChecked();
  await page.getByRole("group", { name: /occasional travel/ }).getByLabel("Depends on location and frequency").check();
  await page.getByRole("button", { name: /Continue/ }).click();

  // 6. GO LIVE: the summary shows every answer; the accuracy box and the two required consents unlock the button.
  await expect(page).toHaveURL(/\/join\/review$/);
  await step(6);
  const summary = page.getByRole("region", { name: "Your details" });
  for (const text of ["Ada Lovelace", "Senior platform engineer", "Edinburgh", "£600/day", "£500/day", "Outside", "Scotland", "Edinburgh, Scotland", "Stirling, Scotland", "Remote", "Depends on location and frequency"])
    await expect(summary).toContainText(text);
  const accurate = page.getByLabel(/information I have entered is accurate/);
  const choices = page.getByRole("group", { name: "Your choices" }).getByRole("checkbox");
  await expect(accurate).not.toBeChecked();
  await expect(choices).toHaveCount(2);
  for (const box of await choices.all()) await expect(box).not.toBeChecked();
  const goLive = page.getByRole("button", { name: /Go LIVE/ });
  await expect(goLive).toBeDisabled();
  await accurate.check();
  await choices.nth(0).check();
  await expect(goLive).toBeDisabled();
  await choices.nth(1).check();
  await expect(goLive).toBeEnabled();
  await goLive.click();

  // If the CV is still being read, the request is kept and completed in the background (checked every minute).
  // 7. Get the app (app-first): Founding wording, no demo/"coming soon"/bypass controls, no fake store links.
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 150_000 });
  await expect(page.getByRole("heading", { name: "Welcome to LOOP." })).toBeVisible();
  await expect(page.getByText("You're LIVE. Now stay in the LOOP.")).toBeVisible();
  await expect(page.getByText("Complete your app sign-in to become eligible for Founding Membership.")).toBeVisible();
  await expect(page.getByText(/coming soon/i)).toHaveCount(0);
  await expect(page.getByText(/Continue without app/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Preview contractor app/ })).toHaveCount(0);
  await expect(page.locator('a[href*="apps.apple.com"], a[href*="play.google.com"]')).toHaveCount(0); // none configured in test builds

  // 8. My LOOP shows what was entered.
  await page.getByRole("link", { name: /Go to My LOOP/ }).click();
  await expect(page).toHaveURL(/\/my-loop$/);
  await expect(page.getByRole("heading", { name: "Ada Lovelace", level: 1 })).toBeVisible();
  await expect(page.getByText("Senior platform engineer").first()).toBeVisible();
  await expect(page.getByText("Terraform")).toBeVisible();
  // The photograph chosen at registration was persisted and is shown (QA-005), not just the initials.
  const photo = page.getByRole("img", { name: "Profile photograph" });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  // 9. Edit my profile (the reference's "Profile updates").
  // The tab row no longer links here (the dashboard's "Edit my profile" opens an in-page editor), so go to the page directly.
  await page.goto("/my-loop/edit");
  await expect(page).toHaveURL(/\/my-loop\/edit$/);
  await expect(page.getByRole("heading", { name: "Edit my profile", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Update your contract end date/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Add your latest assignment/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Confirm your profile is current/ })).toBeVisible();
});

test("@api registration started on one device resumes on another with a fresh code", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const email = `resume+${stamp}@example.com`;

  await page.goto("/join");
  await page.getByRole("group", { name: /UK based/ }).getByLabel("Yes").check();
  await page.getByRole("group", { name: /right to work/ }).getByLabel("Yes").check();
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByLabel("Full name").fill("Grace Hopper");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Mobile number").fill(`07700 9${String(stamp + 1).slice(-5)}`);
  await page.getByRole("group", { name: "Did someone introduce you to LOOP?" }).getByLabel("No").check();
  await page.getByLabel(/I agree to the LOOP Contractor Terms & Conditions/).check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("status")).toContainText(email, { timeout: 20_000 });

  // Never verified. Later, somewhere else: only the email and a fresh code. The first code blocks a resend for 60s.
  await page.waitForTimeout(61_000);
  const other = await browser.newContext();
  const next = await other.newPage();
  await next.goto("/sign-in");
  await next.getByLabel("Email").fill(email);
  await next.getByRole("button", { name: "Email me a code" }).click();
  await expect(next.getByRole("status")).toContainText(email, { timeout: 20_000 });
  await next.getByLabel("Your code").fill(await otpFor(email));
  await next.getByLabel("Your code").press("Enter");
  await expect(next).toHaveURL(/\/join\/cv$/);
  await other.close();
});

/** Eligibility and the account step, up to the CV step. */
async function createAccount(page: Page, name: string, email: string, mobile: string) {
  await page.goto("/join");
  await page.getByRole("group", { name: /UK based/ }).getByLabel("Yes").check();
  await page.getByRole("group", { name: /right to work/ }).getByLabel("Yes").check();
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Mobile number").fill(mobile);
  await page.getByRole("group", { name: "Did someone introduce you to LOOP?" }).getByLabel("No").check();
  await page.getByLabel(/I agree to the LOOP Contractor Terms & Conditions/).check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("status")).toContainText(email, { timeout: 20_000 });
  await page.getByLabel(/One-time code/).fill(await otpFor(email));
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page).toHaveURL(/\/join\/cv$/);
}

async function uploadLinkFor(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const found = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email} subject:"add your CV"`)}`)).json()) as {
      messages?: { ID: string }[];
    };
    const id = found.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text?: string };
      const link = msg.Text?.match(/\/add-cv\?t=[\w-]+/)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("No upload link arrived in Mailpit");
}

test("@api do it later: finishes the other steps, then goes live when the CV arrives by the emailed link", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `later+${stamp}@example.com`;
  await createAccount(page, "Mary Somerville", email, `07700 9${String(stamp + 2).slice(-5)}`);
  await page.getByRole("button", { name: "Do it later" }).click();

  await expect(page).toHaveURL(/\/join\/profile$/);
  await page.getByLabel("Professional title").fill("Data engineer");
  await page.getByLabel(/Key skills/).fill("SQL, Python, Spark, AWS, Airflow");
  await page.getByLabel("Preferred role 1").fill("Data Engineer");
  await page.getByLabel("Your current town or city").fill("Edinburgh");
  await page.getByLabel(/I confirm my current location is correct/).check();
  await page.getByRole("button", { name: /Continue/ }).click();

  await expect(page).toHaveURL(/\/join\/availability$/);
  await page.getByLabel("Available now").check();
  await page.getByRole("button", { name: /Continue/ }).click();

  await expect(page).toHaveURL(/\/join\/preferences$/);
  await page.getByLabel(/Target day rate/).fill("600");
  await page.getByLabel(/Minimum acceptable day rate/).fill("500");
  await page.getByRole("group", { name: /IR35 preference/ }).getByLabel("Outside").check();
  await page.getByRole("group", { name: "Do you currently use an umbrella company?" }).getByLabel("No").check();
  await page.getByLabel("Scotland").check();
  await page.getByLabel(/I confirm these are the locations/).check();
  await page.getByRole("group", { name: /security clearance/ }).getByLabel("No").check();
  await page.getByRole("group", { name: /fully remote contracts anywhere/ }).getByLabel("Yes").check();
  await page.getByRole("group", { name: /occasional travel/ }).getByLabel("No").check();
  await page.getByRole("button", { name: /Continue/ }).click();

  await expect(page).toHaveURL(/\/join\/review$/);
  await page.getByLabel(/information I have entered is accurate/).check();
  for (const box of await page.getByRole("group", { name: "Your choices" }).getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: /Go LIVE when my CV is in/ }).click();
  await expect(page.getByText(/We’ll take you LIVE and email you/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Go LIVE/ })).toHaveCount(0);

  // Another device, not signed in: only the emailed link.
  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto(await uploadLinkFor(email));
  await phone.locator('input[type="file"]').setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: textPdf() });
  await expect(phone.getByRole("heading", { name: /We're reading your CV|Your CV is added/ })).toBeVisible({ timeout: 30_000 });
  await other.close();

  // The waiting page notices once the background job has taken them live.
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 150_000 });
});
