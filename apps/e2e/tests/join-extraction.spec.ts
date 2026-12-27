import { expect, test, type Page } from "@playwright/test";

// Phase 4A.3 (Gemini final pass): the profile-review step under slow, failed, retried and abandoned CV reading.
// The API is stubbed so each state is deterministic and only the web dev server is needed. What the model returns is
// covered by unit tests and the evaluation harness; here we prove the screen never hangs, never loses typed input, and
// never lets a late answer overwrite an edit or a deliberate clear.

const UPLOAD = "33333333-3333-4333-8333-333333333333";
const URL = `/join/profile?upload=${UPLOAD}`;

type Review = Record<string, unknown>;
const field = (id: string, key: string, value: string) => ({ id, key, suggestedValue: value, sourceExcerpt: value, confidence: 0.9, confirmedValue: null });
const SKILLS = Array.from({ length: 25 }, (_, i) => `Skill${i + 1}`);
const READY: Review = {
  uploadId: UPLOAD,
  status: "READY",
  fields: [
    field("f1", "fullName", "Morgan Testcase"),
    field("f2", "currentRole", "Lead Data Engineer"),
    field("f3", "previousRole", "Data Engineer"),
    ...SKILLS.map((s, i) => field(`s${i}`, "skill", s)),
    field("f4", "location", "Leeds"),
  ],
};
const PENDING: Review = { uploadId: UPLOAD, status: "PENDING", fields: [] };
const failed = (reason: string, retryable = true): Review => ({ uploadId: UPLOAD, status: "COULD_NOT_READ", fields: [], reason, retryable, retriesLeft: retryable ? 3 : 0 });

/** Serves the review from a function the test can change, and records retry presses. */
async function stub(page: Page, review: () => Review) {
  const calls = { retry: 0, reviews: 0 };
  // The account exists before the profile review (issue #41): a signed-in contractor with nothing stored yet.
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const availability = { colour: "GREY", label: "Unconfirmed", lastConfirmedAt: null, underlyingStatus: "UNCONFIRMED", freshnessState: "UNCONFIRMED" };
  await page.route("**/api/v1/me", (r) =>
    r.fulfill(json({ id: "c1", firstName: null, lastName: null, live: false, paused: false, employment: null, availableFrom: null, contractEndDate: null, availability })),
  );
  await page.route("**/api/v1/me/profile/manual", (r) => r.fulfill(json({ headline: null, skills: [] })));
  await page.route("**/api/v1/me/profile/join", (r) =>
    r.fulfill(json({ title: null, preferredRoles: [], additionalRoles: null, linkedinUrl: null, location: null, locationConfirmed: false, includeHomeCity: true })),
  );
  await page.route("**/api/v1/me/photo", (r) => r.fulfill(json({ url: null })));
  await page.route("**/api/v1/cv/uploads/*/extraction", (r) => {
    calls.reviews++;
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(review()) });
  });
  await page.route("**/api/v1/cv/uploads/*/extraction/retry", (r) => {
    calls.retry++;
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(PENDING) });
  });
  return calls;
}

test("reading shows a distinct pending state, then fills the profile with all evidenced skills (no 20 cap)", async ({ page }) => {
  let ready = false;
  await stub(page, () => (ready ? READY : PENDING));
  await page.goto(URL);
  await expect(page.getByText("Reading your CV", { exact: true })).toBeVisible();
  await expect(page.getByText("Your profile has been pre-filled", { exact: true })).toHaveCount(0);
  ready = true;
  await expect(page.getByText("Your profile has been pre-filled", { exact: true })).toBeVisible({ timeout: 15_000 });
  for (const phrase of ["AI profile suggestions", "AI can make mistakes. Check every field, correct anything wrong and add what's missing.", "Nothing is final until you confirm your details."])
    await expect(page.getByText(phrase)).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Morgan Testcase");
  const skills = (await page.getByLabel(/Key skills/).inputValue()).split(", ");
  expect(skills).toHaveLength(25);
  expect(skills[0]).toBe("Skill1");
});

test("a field the contractor typed into and cleared is not refilled by a late answer, and typed values survive", async ({ page }) => {
  let ready = false;
  await stub(page, () => (ready ? READY : PENDING));
  await page.goto(URL);
  await expect(page.getByText("Reading your CV", { exact: true })).toBeVisible();
  await page.getByLabel(/Key skills/).fill("temporary");
  await page.getByLabel(/Key skills/).fill("");
  await page.getByLabel("Professional title").fill("My own title");
  ready = true;
  await expect(page.getByText("Your profile has been pre-filled", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel(/Key skills/)).toHaveValue("");
  await expect(page.getByLabel("Professional title")).toHaveValue("My own title");
  await expect(page.getByLabel("Full name")).toHaveValue("Morgan Testcase");
});

test("a timed-out read offers Retry and Continue manually, and Retry reuses the stored CV and keeps typed input", async ({ page }) => {
  let state: Review = failed("TIMED_OUT");
  const calls = await stub(page, () => state);
  await page.goto(URL);
  await expect(page.getByText("Reading your CV took too long", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue manually" })).toBeVisible();
  await page.getByLabel("Full name").fill("Typed Name");
  state = READY;
  await page.getByRole("button", { name: "Retry reading my CV" }).click();
  await expect(page.getByText("Your profile has been pre-filled", { exact: true })).toBeVisible({ timeout: 15_000 });
  expect(calls.retry).toBe(1);
  await expect(page.getByLabel("Full name")).toHaveValue("Typed Name");
  await expect(page.getByLabel("Professional title")).toHaveValue("Lead Data Engineer");
});

test("Continue manually stops waiting for good: a later answer never fills the form, and required fields still apply", async ({ page }) => {
  let state: Review = failed("AI_UNAVAILABLE");
  await stub(page, () => state);
  await page.goto(URL);
  await page.getByRole("button", { name: "Continue manually" }).click();
  await expect(page.getByText("You're entering your details yourself.")).toBeVisible();
  state = READY;
  await page.waitForTimeout(4000); // longer than one poll
  await expect(page.getByLabel("Full name")).toHaveValue("");
  await expect(page.getByLabel(/Key skills/)).toHaveValue("");
  await page.getByLabel("Full name").fill("Ada Lovelace");
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page.getByRole("alert")).toContainText("at least 5 relevant skills");
});

test("an unreadable file offers no Retry, only manual entry", async ({ page }) => {
  await stub(page, () => failed("UNREADABLE", false));
  await page.goto(URL);
  await expect(page.getByText("We couldn't read your CV", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Retry/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue manually" })).toBeVisible();
});

test("when Retry cannot be started the contractor is told and can still continue manually", async ({ page }) => {
  await stub(page, () => failed("TIMED_OUT"));
  await page.route("**/api/v1/cv/uploads/*/extraction/retry", (r) => r.fulfill({ status: 429, contentType: "application/json", body: "{}" }));
  await page.goto(URL);
  await page.getByRole("button", { name: "Retry reading my CV" }).click();
  await expect(page.getByText("We couldn't start another attempt")).toBeVisible();
  await page.getByRole("button", { name: "Continue manually" }).click();
  await expect(page.getByText("You're entering your details yourself.")).toBeVisible();
});

test("status changes are announced through one persistent live region", async ({ page }) => {
  let state: Review = PENDING;
  await stub(page, () => state);
  await page.goto(URL);
  // Scoped to the pre-fill region: other parts of the page (the photo hint) are also role="status".
  const live = page.locator('[role="status"][aria-atomic="true"]');
  await expect(live).toHaveCount(1);
  await expect(live).toContainText("Reading your CV");
  state = failed("TIMED_OUT");
  await expect(live).toContainText("took too long", { timeout: 15_000 });
  await expect(live).toHaveCount(1);
});
