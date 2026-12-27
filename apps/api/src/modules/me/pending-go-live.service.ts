import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@loop/db";
import { logger } from "../../common/logger.js";
import { loadEnv } from "../../config/index.js";
import { EMAIL_SENDER, type EmailSender } from "../auth/email-sender.js";
import { renderNowLiveEmail } from "../auth/email-templates.js";
import { InboxService } from "../messaging/inbox.service.js";
import { GoLiveService } from "./go-live.service.js";

/** Issue #41: finishes going live for those who asked while their CV was still missing, once one is accepted. */
@Injectable()
export class PendingGoLiveService {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(
    @Inject(GoLiveService) private readonly goLive: GoLiveService,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    @Inject(InboxService) private readonly inbox: InboxService,
  ) {}

  async run(now = new Date()): Promise<number> {
    const waiting = await prisma.contractor.findMany({
      where: { goLiveRequestedAt: { not: null }, live: false, erasedAt: null, erasureRequestedAt: null },
      select: { id: true },
    });
    if (waiting.length === 0) return 0;
    // Most of those waiting have no CV yet: only look further at the ones with a stored file.
    const withCv = await prisma.cvUpload.findMany({
      where: { contractorId: { in: waiting.map((w) => w.id) }, status: "READY" },
      distinct: ["contractorId"],
      select: { contractorId: true },
    });
    let done = 0;
    for (const { contractorId } of withCv) {
      if (!contractorId) continue;
      try {
        if (!(await this.goLive.completeRequested(contractorId, now))) continue;
        done++;
        await this.announce(contractorId);
      } catch (e) {
        logger.error({ contractorId, errorName: e instanceof Error ? e.name : "unknown" }, "pending go-live failed");
      }
    }
    return done;
  }

  private async announce(contractorId: string): Promise<void> {
    await this.inbox.notify(contractorId, "CONFIRMATION", "You're LIVE", "We've got your CV, so your profile is now LIVE.", "MY_LOOP");
    const c = await prisma.contractor.findUnique({ where: { id: contractorId }, select: { email: true, firstName: true } });
    if (c?.email) await this.sender.send(c.email, renderNowLiveEmail({ firstName: c.firstName, url: `${loadEnv().APP_BASE_URL}/my-loop` }));
  }
}
