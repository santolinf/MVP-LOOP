import { Injectable } from "@nestjs/common";
import type { PgBoss } from "pg-boss";
import { createBoss } from "../../common/job-boss.js";
import { loadEnv } from "../../config/index.js";

export const JOB_QUEUE = Symbol("JOB_QUEUE");

export interface JobSendOptions {
  retryLimit?: number;
  retryDelay?: number;
  retryBackoff?: boolean;
  singletonKey?: string;
}

/** Producer side of the job queue; injectable so tests can fake it. */
export interface JobQueue {
  send(name: string, data: object, options?: JobSendOptions): Promise<void>;
}

/** Lazily starts a pg-boss producer (the API process does not run the worker's instance). */
@Injectable()
export class JobQueueService implements JobQueue {
  private boss: Promise<PgBoss> | undefined;
  private readonly queues = new Set<string>();

  private start(): Promise<PgBoss> {
    this.boss ??= (async () => {
      const boss = createBoss(loadEnv().DATABASE_URL);
      await boss.start();
      return boss;
    })();
    return this.boss;
  }

  async send(name: string, data: object, options: JobSendOptions = {}): Promise<void> {
    const boss = await this.start();
    if (!this.queues.has(name)) {
      await boss.createQueue(name);
      this.queues.add(name);
    }
    await boss.send(name, data, options);
  }
}
