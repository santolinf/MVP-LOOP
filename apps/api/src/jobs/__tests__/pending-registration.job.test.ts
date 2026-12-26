import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  pendingRegistration: { deleteMany: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
  emailSuppression: { findUnique: vi.fn() },
}));
vi.mock("@loop/db", () => ({ prisma: db }));

import { runPendingRegistration } from "../pending-registration.job.js";

const noon = new Date("2026-12-28T12:00:00Z");
const sender = { send: vi.fn() };
const run = (now = noon) => runPendingRegistration(now, { sender: sender as never, baseUrl: "https://loop.example" });

beforeEach(() => {
  vi.clearAllMocks();
  db.pendingRegistration.deleteMany.mockResolvedValue({ count: 0 });
  db.pendingRegistration.findMany.mockResolvedValue([{ id: "p1", email: "a@example.com" }]);
  db.pendingRegistration.updateMany.mockResolvedValue({ count: 1 });
  db.emailSuppression.findUnique.mockResolvedValue(null);
});

describe("pending registration job (issue #41)", () => {
  it("purges after 30 days and reminds records an hour old that were never reminded", async () => {
    expect(await run()).toEqual({ purged: 0, sent: 1, failed: 0 });
    expect(db.pendingRegistration.deleteMany).toHaveBeenCalledWith({ where: { createdAt: { lt: new Date("2026-11-28T12:00:00Z") } } });
    expect(db.pendingRegistration.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { reminderSentAt: null, createdAt: { lte: new Date("2026-12-28T11:00:00Z") } } }),
    );
    expect(sender.send).toHaveBeenCalledWith("a@example.com", expect.objectContaining({ text: expect.stringContaining("https://loop.example/join") }));
  });

  it("sends nothing in quiet hours", async () => {
    await run(new Date("2026-12-28T22:00:00Z"));
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("sends nothing another run has claimed, or to a suppressed address", async () => {
    db.pendingRegistration.updateMany.mockResolvedValueOnce({ count: 0 });
    await run();
    db.emailSuppression.findUnique.mockResolvedValue({ reason: "HARD_BOUNCE" });
    await run();
    expect(sender.send).not.toHaveBeenCalled();
  });
});
