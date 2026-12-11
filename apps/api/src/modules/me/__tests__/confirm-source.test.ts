import { describe, expect, it, vi } from "vitest";
import { MeController } from "../me.controller.js";

// B4 freshness records where each confirmation came from; the server derives it from the session.
function controller(clientType: "WEB" | "MOBILE_APP" | null) {
  const confirmAvailability = vi.fn(async () => ({}));
  const sessions = { clientTypeOf: vi.fn(async () => clientType) };
  const unused = {} as never;
  const subject = new MeController(
    { confirmAvailability } as never,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    sessions as never,
  );
  return { subject, confirmAvailability };
}

const BODY = { employment: "PERMANENT", availableFrom: null, contractEndDate: null } as const;

describe("availability confirmation source", () => {
  it.each([
    ["an app session", "MOBILE_APP", "APP"],
    ["a web session", "WEB", "WEB"],
  ] as const)("records %s", async (_name, clientType, source) => {
    const { subject, confirmAvailability } = controller(clientType);
    await subject.confirm("c1", BODY, "key", { sessionId: "s1" });
    expect(confirmAvailability).toHaveBeenCalledWith("c1", BODY, expect.any(Date), source);
  });
});
