import { PgBoss } from "pg-boss";
import { logger } from "./logger.js";

/**
 * Every pg-boss instance must be built here. Node ends the process when an emitted "error" has no listener, so a
 * brief database outage would take the API down; pg-boss carries on by itself once the database is back.
 */
export function createBoss(connectionString: string, log: Pick<typeof logger, "error"> = logger): PgBoss {
  const boss = new PgBoss(connectionString);
  // The message only: the error object carries the database client and its connection settings.
  boss.on("error", (err: Error & { queue?: string }) => log.error({ reason: err.message, queue: err.queue }, "job queue error"));
  return boss;
}
