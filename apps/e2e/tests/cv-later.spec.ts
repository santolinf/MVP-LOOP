import { expect, test } from "@playwright/test";
import { textPdf } from "./cv-fixture";

// Issue #41, "Do it later": the CV step and the emailed-link upload page. The API is stubbed.
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

test("both CV choices are visible on a phone without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const availability = { colour: "GREY", label: "Unconfirmed", lastConfirmedAt: null, underlyingStatus: "UNCONFIRMED", freshnessState: "UNCONFIRMED" };
  await page.route("**/api/v1/me", (r) =>
    r.fulfill(json({ id: "c1", firstName: "Ada", lastName: "Lovelace", live: false, paused: false, employment: null, availableFrom: null, contractEndDate: null, availability })),
  );
  await page.goto("/join/cv");
  await expect(page.getByText("Choose from phone or cloud")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Do it later" })).toBeInViewport();
});

test("the emailed link uploads a CV without signing in and shows nothing about the account", async ({ page }) => {
  let state = "NEEDED";
  const bodies: unknown[] = [];
  await page.route("**/api/v1/cv-links/status", (r) => r.fulfill(json({ state })));
  await page.route("**/api/v1/cv-links/uploads", (r) => {
    bodies.push(r.request().postDataJSON());
    return r.fulfill(json({ uploadId: "u1", uploadUrl: "/__e2e/upload", method: "PUT", headers: {}, expiresInSeconds: 60, maxBytes: 1000000 }));
  });
  await page.route("**/__e2e/upload", (r) => r.fulfill({ status: 200, body: "" }));
  await page.route("**/api/v1/cv-links/uploads/u1/complete", (r) => {
    state = "DONE";
    return r.fulfill(json({ uploadId: "u1", status: "READY", message: null }));
  });
  await page.goto("/add-cv?t=abcdefghijklmnopqrstuvwxyz");
  await expect(page.getByRole("heading", { name: "Add your CV", level: 1 })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: textPdf() });
  await expect(page.getByRole("heading", { name: "Your CV is added" })).toBeVisible();
  expect(bodies).toEqual([expect.objectContaining({ token: "abcdefghijklmnopqrstuvwxyz", mimeType: "application/pdf" })]);
});

test("an expired link offers sign-in", async ({ page }) => {
  await page.route("**/api/v1/cv-links/status", (r) => r.fulfill(json({ state: "EXPIRED" })));
  await page.goto("/add-cv?t=abcdefghijklmnopqrstuvwxyz");
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("after a late upload, My LOOP's CV page shows the reading, then the suggestions and the next step", async ({ page }) => {
  let uploaded = false;
  let status = "PENDING";
  const availability = { colour: "GREY", label: "Unconfirmed", lastConfirmedAt: null, underlyingStatus: "UNCONFIRMED", freshnessState: "UNCONFIRMED" };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const change = { id: "ch1", cvVersionId: "v1", key: "skill", kind: "ADDED", material: true, previousValue: null, proposedValue: "Spark", proposedExcerpt: "Spark" };
    switch (path) {
      case "/me":
        return route.fulfill(json({ id: "c1", firstName: "Ada", lastName: "Lovelace", live: false, paused: false, employment: null, availableFrom: null, contractEndDate: null, availability }));
      case "/me/cv/versions":
        return route.fulfill(json({ items: uploaded ? [{ id: "v1", versionNumber: 1, uploadId: "u1", createdAt: "2026-12-27T10:00:00Z", pendingChanges: 0 }] : [] }));
      case "/me/cv/changes":
        return route.fulfill(json({ items: status === "READY" ? [change] : [] }));
      case "/me/review":
        return route.fulfill(json({ live: false, status: "ACTION_NEEDED", nextStep: "REVIEW", latestCvUploadId: "u1", cv: { state: "ACCEPTED", problem: null }, goLiveRequested: false }));
      case "/cv/uploads":
        return route.fulfill(json({ uploadId: "u1", uploadUrl: "/__e2e/upload", method: "PUT", headers: {}, expiresInSeconds: 60, maxBytes: 1000000 }));
      case "/cv/uploads/u1/complete":
        uploaded = true;
        return route.fulfill(json({ uploadId: "u1", status: "READY", message: null }));
      case "/cv/uploads/u1/extraction":
        return route.fulfill(json({ uploadId: "u1", status, fields: [] }));
      default:
        return route.fulfill(json({}, 404));
    }
  });
  await page.route("**/__e2e/upload", (r) => r.fulfill({ status: 200, body: "" }));

  await page.goto("/my-loop/cv");
  await expect(page.getByRole("heading", { name: "Add your CV" })).toBeVisible();
  await page.getByLabel("Choose a CV").setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: textPdf() });
  await page.getByRole("button", { name: "Upload CV" }).click();
  const latest = page.getByRole("region", { name: "Your latest CV" });
  await expect(latest).toContainText("Reading your CV…");
  status = "READY";
  await expect(latest).toContainText("We found 1 suggestion below", { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Changes to review" })).toBeVisible();
  await expect(latest.getByRole("link", { name: /Finish and go live/ })).toHaveAttribute("href", "/join/review");
  await page.screenshot({ path: process.env.SHOT ?? "test-results/cv-page.png", fullPage: true });
});

test("the stop link ends CV reminders only once the button is pressed", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/v1/**", (route) => {
    const stop = route.request().url().endsWith("/cv-links/stop-reminders");
    if (stop) calls++;
    return route.fulfill(json(stop ? { unsubscribed: true } : {}, stop ? 200 : 401));
  });
  await page.goto("/stop-reminders?t=someone-at-all.signed-token");
  const button = page.getByRole("button", { name: "Stop reminders" });
  await expect(button).toBeVisible();
  expect(calls).toBe(0);
  await button.click();
  await expect(page.getByRole("heading", { name: "Reminders stopped" })).toBeVisible();
});

test("issue #41: opening a shared link is counted with its source", async ({ page }) => {
  const opened: unknown[] = [];
  await page.route("**/api/v1/**", (route) => {
    const hit = route.request().url().endsWith("/public/invitations/opened");
    if (hit) opened.push(route.request().postDataJSON());
    return route.fulfill(json(hit ? { ok: true } : {}, hit ? 200 : 401));
  });
  await page.goto("/?ref=ABCD2345&s=wa");
  await expect.poll(() => opened[0]).toEqual({ source: "wa" });
});
