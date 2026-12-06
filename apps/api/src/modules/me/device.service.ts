import { createHash } from "node:crypto";
import { BadRequestException, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { prisma } from "@loop/db";
import type { RegisterDevice, RegisterDeviceResult } from "@loop/contracts";
import { AuditService } from "../../common/audit.service.js";
import { SessionService } from "../auth/session.service.js";

const sha256 = (v: string): string => createHash("sha256").update(v).digest("hex");

/** Phase 11A WP2: registers the app install behind a MOBILE_APP session. Web sessions have no device. */
@Injectable()
export class DeviceService {
  constructor(
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Upserts the caller's device keyed by session. Audits creation and push-token changes, not every touch. */
  async register(
    contractorId: string,
    sessionId: string | undefined,
    installId: string | undefined,
    input: RegisterDevice,
    now = new Date(),
  ): Promise<RegisterDeviceResult> {
    if (!sessionId || (await this.sessions.clientTypeOf(sessionId)) !== "MOBILE_APP") {
      throw new ForbiddenException("Only app sessions can register a device");
    }
    if (!installId || installId.length > 128) throw new BadRequestException("A valid x-device-id header is required");

    const { device, created, tokenChanged } = await prisma.$transaction(async (tx) => {
      const existing = await tx.device.findUnique({ where: { sessionId } });
      const tokenChanged = (existing?.pushToken ?? null) !== input.pushToken;
      if (input.pushToken && tokenChanged) {
        // A token belongs to one install: a reinstall or new sign-in takes it over from the stale row.
        await tx.device.updateMany({ where: { pushToken: input.pushToken, NOT: { sessionId } }, data: { pushToken: null, pushTokenUpdatedAt: now } });
      }
      const fields = {
        platform: input.platform,
        installIdHash: sha256(installId),
        appVersion: input.appVersion,
        osVersion: input.osVersion,
        lastSeenAt: now,
        ...(tokenChanged ? { pushToken: input.pushToken, pushTokenUpdatedAt: now } : {}),
      };
      const device = existing
        ? await tx.device.update({ where: { sessionId }, data: fields })
        : await tx.device.create({ data: { ...fields, contractorId, sessionId, pushToken: input.pushToken, pushTokenUpdatedAt: input.pushToken ? now : null } });
      return { device, created: !existing, tokenChanged };
    });

    if (created || tokenChanged) {
      // Never put the push token itself in the audit trail.
      await this.audit.record({
        actorId: contractorId,
        entityType: "Device",
        entityId: device.id,
        action: created ? "DEVICE_REGISTERED" : "DEVICE_PUSH_TOKEN_CHANGED",
        after: { sessionId, platform: device.platform, appVersion: device.appVersion, pushTokenRegistered: !!device.pushToken },
      });
    }
    return {
      id: device.id,
      platform: device.platform,
      appVersion: device.appVersion,
      osVersion: device.osVersion,
      pushTokenRegistered: !!device.pushToken,
      lastSeenAt: device.lastSeenAt.toISOString(),
    };
  }
}
