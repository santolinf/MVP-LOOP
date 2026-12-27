import type { PgBoss } from "pg-boss";
import { prisma } from "@loop/db";
import { FUNNEL_RETENTION_DAYS, funnelCounts, londonDate } from "@loop/domain";
import { logger } from "../common/logger.js";

export const FUNNEL_ROLLUP = "funnel-rollup";

/** Adds journeys past retention to their month's totals and deletes them, in one transaction so none counts twice. */
export async function runFunnelRollup(now = new Date()): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const old = await tx.funnelJourney.findMany({ where: { createdAt: { lt: new Date(now.getTime() - FUNNEL_RETENTION_DAYS * 86_400_000) } }, take: 5000 });
    if (old.length === 0) return 0;
    const months = new Map<string, typeof old>();
    for (const j of old) {
      const month = londonDate(j.createdAt).slice(0, 7);
      months.set(month, [...(months.get(month) ?? []), j]);
    }
    for (const [month, journeys] of months) {
      for (const c of funnelCounts(journeys)) {
        const key = { month, step: c.step, source: c.source, device: c.device, reminderStep: c.reminderStep ?? -1 };
        await tx.funnelTotal.upsert({ where: { month_step_source_device_reminderStep: key }, create: { ...key, count: c.count }, update: { count: { increment: c.count } } });
      }
    }
    const gone = await tx.funnelJourney.deleteMany({ where: { id: { in: old.map((j) => j.id) } } });
    // Another run took some of them: undo, rather than count them twice.
    if (gone.count !== old.length) throw new Error("funnel rollup overlapped");
    return gone.count;
  });
}

/** Daily. Singleton key: one run at a time. */
export async function registerFunnelRollup(boss: PgBoss): Promise<void> {
  await boss.createQueue(FUNNEL_ROLLUP);
  await boss.work(FUNNEL_ROLLUP, async () => {
    const rolled = await runFunnelRollup();
    if (rolled > 0) logger.info({ rolled }, "funnel journeys rolled up");
  });
  await boss.schedule(FUNNEL_ROLLUP, "40 3 * * *", {}, { singletonKey: FUNNEL_ROLLUP });
}
