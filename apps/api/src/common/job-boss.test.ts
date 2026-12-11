import { describe, expect, it, vi } from "vitest";
import { createBoss } from "./job-boss.js";

// Building an instance opens no connection; nothing here needs a database.
const URL = "postgresql://user:not-a-real-password@127.0.0.1:1/none";

describe("createBoss", () => {
  it("logs an emitted error instead of letting it end the process", () => {
    const log = { error: vi.fn() };
    const boss = createBoss(URL, log);
    const err = Object.assign(new Error("Connection terminated unexpectedly"), { queue: "privacy.erase", client: { password: "x" } });

    expect(() => boss.emit("error", err)).not.toThrow();
    expect(log.error).toHaveBeenCalledWith({ reason: "Connection terminated unexpectedly", queue: "privacy.erase" }, "job queue error");
  });
});
