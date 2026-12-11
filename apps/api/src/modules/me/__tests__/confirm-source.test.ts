import { describe, expect, it, vi } from "vitest";
import { MeController } from "../me.controller.js";

// Confirmations (B4) and consent changes (ADR 0006) record where they came from; the server derives it from the session.
function controller(clientType: "WEB" | "MOBILE_APP") {
  const confirmAvailability = vi.fn(async () => ({}));
  const update = vi.fn(async () => ({ items: [] }));
  const sessions = { clientTypeOf: vi.fn(async () => clientType) };
  const unused = {} as never;
  const subject = new MeController(
    { confirmAvailability } as never,
    unused,
    { update } as never,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    sessions as never,
  );
  return { subject, confirmAvailability, update };
}

const BODY = { employment: "PERMANENT", availableFrom: null, contractEndDate: null } as const;
const CHANGES = { changes: [{ purpose: "LOOP_MARKETING" as const, granted: false as const }] };

describe("recorded source", () => {
  it.each([
    ["an app session", "MOBILE_APP", "APP"],
    ["a web session", "WEB", "WEB"],
  ] as const)("is taken from %s", async (_name, clientType, source) => {
    const { subject, confirmAvailability, update } = controller(clientType);
    await subject.confirm("c1", BODY, "key", { sessionId: "s1" });
    await subject.updateConsents("c1", CHANGES as never, { ip: "1.2.3.4", sessionId: "s1" });
    expect(confirmAvailability).toHaveBeenCalledWith("c1", BODY, expect.any(Date), source);
    expect(update).toHaveBeenCalledWith("c1", CHANGES, "1.2.3.4", expect.any(Date), source);
  });
});
