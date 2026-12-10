import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ConfirmLinkFallback, ConfirmLinkPage } from "./confirm-link-page";

const html = (location: string, element: React.ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <StaticRouter location={location}>{element}</StaticRouter>
    </QueryClientProvider>,
  );

const BUTTON = "Yes, nothing has changed";

describe("ConfirmLinkPage", () => {
  it("asks before confirming", () => {
    expect(html(`/confirm?t=${"a".repeat(43)}`, <ConfirmLinkPage />)).toContain(BUTTON);
  });

  it.each(["/confirm", "/confirm?t=", "/confirm?t=too-short"])("treats %s as an invalid link", (location) => {
    const out = html(location, <ConfirmLinkPage />);
    expect(out).toContain("isn&#x27;t valid");
    expect(out).not.toContain(BUTTON);
  });
});

describe("ConfirmLinkFallback", () => {
  it.each([
    ["INVALID", "isn&#x27;t valid"],
    ["USED", "already been used"],
    ["EXPIRED", "has expired"],
    ["FACTS_CHANGED", "details have changed"],
    ["END_DATE_PASSED", "end date has passed"],
  ] as const)("explains %s and sends the contractor to availability", (reason, text) => {
    const out = html("/confirm", <ConfirmLinkFallback reason={reason} />);
    expect(out).toContain(text);
    expect(out).toContain("Nothing has been changed");
    expect(out).toContain('href="/sign-in?next=%2Fmy-loop%2Favailability"');
  });
});
